"""Build the client-only views from approved, local VEA sources."""
import base64
import hashlib
import chat
import shell
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

HERE = Path(__file__).resolve().parent
PUBLIC_CORE_GRAPH = 'e1aa2f97e471e89f52832dc59135c63de3ac999a3bbfb83c2ec41883c72c1b23'
PUBLIC_SOURCE_REGISTRY_SHA256 = '5aa4ba7bb677bcdc4f0309b4d6833b6cba753d6fb3eb12b10c33f8eef6750346'
# Guides added after the published evidence was frozen. No published result covers them.
LATER_GUIDES = {'reincarnation'}
EVIDENCE_REF = '5e5fe57f5e9f2c4ac1e7e06abdb46d505d3bd579'
HOSTS = {
    '': 'Universal', 'openai': 'OpenAI', 'claude': 'Claude', 'gemini': 'Gemini',
    'azure': 'Azure OpenAI', 'bedrock': 'AWS Bedrock', 'cohere': 'Cohere',
    'copilot': 'GitHub Copilot', 'deepseek': 'DeepSeek', 'grok': 'Grok',
    'huggingface': 'Hugging Face', 'llama': 'Llama', 'mistral': 'Mistral', 'qwen': 'Qwen',
}


def read(path):
    return path.read_text(encoding='utf8')


def load(path):
    return json.loads(read(path))


def inline(data):
    return (json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('<', r'\u003c')
            .replace('>', r'\u003e').replace('&', r'\u0026')
            .replace('\u2028', r'\u2028').replace('\u2029', r'\u2029'))


def evidence_graph(graph, engine, expected):
    """Preserve the complete historical graph independently of later routing changes."""
    if engine.digest(graph) != PUBLIC_CORE_GRAPH:
        raise ValueError('Use the reviewed VEA prompt-guidance checkout documented in README')
    measured = graph.keys() - LATER_GUIDES
    old = load(HERE / 'published-guides.json')
    if not LATER_GUIDES <= graph.keys() or old.keys() != measured or any(set(v) != {'cost', 'sha256'} for v in old.values()):
        raise ValueError('Unexpected guide snapshot')
    archived = load(HERE / 'published-graph.json')
    if archived.keys() != measured or any(
            any(archived[key].get(field) != val for field, val in row.items())
            for key, row in old.items()):
        raise ValueError('Historical guide snapshot does not match the archived graph')
    if engine.digest(archived) != expected:
        raise ValueError('Historical graph does not match the published evidence')
    return archived


def reference_rows(core):
    current_registry = (core / 'registry/sources.json').read_bytes()
    if hashlib.sha256(current_registry).hexdigest() != PUBLIC_SOURCE_REGISTRY_SHA256:
        raise ValueError('Use the reviewed Core source registry, not the historical Lab register')
    registry = json.loads(current_registry)
    docs = load(core / 'registry/prompt-sources.json')
    if docs['use'] != 'reference_only':
        raise ValueError('Review the documentation usage policy')
    allowed = {'permitted_adapt', 'permitted_reference_only', 'blocked_unclear_rights', 'blocked_restrictive'}
    groups = {'skill': [], 'method': [], 'prompt': []}
    reviewed_by = {}
    for decision in load(core / 'registry/adaptations.json').values():
        for source_id, pin in decision.get('pins', {}).items():
            reviewed_by[source_id] = max(reviewed_by.get(source_id, ''), pin['reviewed_utc'])
    for record in registry['sources']:
        url = record['canonical_url']
        kind = 'skill' if record['kind'] == 'skill_repo' else 'method'
        name = (urlsplit(url).path.strip('/') if urlsplit(url).hostname == 'github.com'
                else record['id'].replace('-', ' ').title())
        groups[kind].append([kind, name, url, record['rights_status'], reviewed_by.get(record['id'], record['access_date'])])
    for record in docs['sources'].values():
        groups['prompt'].append(['prompt', record['source'], record['url'], 'permitted_reference_only', docs['reviewed_utc']])
    # Interleave the three groups without dropping the longer repository list.
    rows = []
    for i in range(max(map(len, groups.values()))):
        for kind in ('prompt', 'method', 'skill'):
            if i < len(groups[kind]):
                rows.append(groups[kind][i])
    urls = set()
    for _, label, url, rights, reviewed in rows:
        parts = urlsplit(url)
        if (not label or rights not in allowed or url in urls or parts.scheme != 'https'
                or not parts.hostname or parts.username is not None or any(c.isspace() for c in url)):
            raise ValueError('Invalid or duplicate reference')
        urls.add(url)
    if len(urls) != registry['counts']['total'] + len(docs['sources']):
        raise ValueError('Incomplete source list')
    return rows


def skill_sources(core):
    registry = {r['id']: r for r in load(core / 'registry/sources.json')['sources']}
    adapters = load(core / 'registry/adaptations.json')
    catalog = load(core / 'catalog.json')
    if adapters.keys() != catalog.keys():
        raise ValueError('Incomplete skill attribution')
    refs, dates = {}, {}
    for key, adapter in sorted(adapters.items()):
        rows = []
        for ref in adapter['sources']:
            source = registry[ref]
            url = source['canonical_url']
            pin = adapter.get('pins', {}).get(ref)
            rev = pin['revision'] if pin else source['revision']
            reviewed = pin['reviewed_utc'] if pin else source['access_date']
            committed = (pin['commit_date'] if pin else source.get('review_commit_date', ''))[:10]
            if not all(re.fullmatch(r'\d{4}-\d{2}-\d{2}', d) for d in (reviewed, committed)):
                raise ValueError('Missing review dates for ' + ref)
            dates.setdefault(key, {})[rev] = [reviewed, committed]
            match = re.fullmatch(r'https://github\.com/([A-Za-z0-9-]{1,39})/([A-Za-z0-9_.-]+)', url)
            if not match or not re.fullmatch('[0-9a-f]{40}', rev) or source['rights_status'] != 'permitted_adapt':
                raise ValueError('Invalid adaptation reference: ' + ref)
            owner, repo = match.groups()
            rows.append([owner, repo, rev])
        if not rows:
            raise ValueError('Missing adaptation reference: ' + key)
        refs[key] = rows
    # Profiles and external projects are navigation only. Never fold them into
    # the reviewed registry or treat a project as an adaptation by association.
    projects = load(HERE / 'github_projects.json')
    repos = {r['canonical_url'].removeprefix('https://github.com/')
             for r in registry.values() if r['canonical_url'].startswith('https://github.com/')}
    if not projects['upstream'].keys() <= repos:
        raise ValueError('Upstream mapping without a reviewed fork')
    more = [*projects['related'], *projects['upstream'].values()]
    for person in projects['profiles']:
        if not re.fullmatch(r'[A-Za-z .-]+', person['name']):
            raise ValueError('Invalid GitHub display name')
        more.append(person['owner'] + '/' + person['repo'])
    if len(set(more)) != len(more) or repos.intersection(more):
        raise ValueError('Duplicate GitHub project')
    if not re.fullmatch(r'https://gist[.]github[.]com/karpathy/[a-f0-9]{32}', projects['wiki']):
        raise ValueError('Unexpected project note URL')
    repos.update(more)
    if any(not re.fullmatch(r'[A-Za-z0-9-]{1,39}/[A-Za-z0-9_.-]+', repo) for repo in repos):
        raise ValueError('Invalid public GitHub path')
    owners = {name.split('/')[0] for name in repos}
    avatars = load(HERE / 'owner_avatars.json')
    pending = load(HERE / 'owner_avatar_pending.json')
    if set(avatars).intersection(pending) or set(avatars) | set(pending) != owners:
        raise ValueError('Unexpected portrait coverage')
    if not all(type(value) is int and value > 0 for value in pending.values()):
        raise ValueError('Missing verified public account identity')
    photos = {}
    for owner, photo in avatars.items():
        content = base64.b64decode(photo['image'], validate=True)
        mime = ('png' if content.startswith(b'\x89PNG\r\n\x1a\n') else
                'jpeg' if content.startswith(b'\xff\xd8\xff') else None)
        if (not mime or len(content) > 24576 or photo['size'] not in (40, 48, 64, 96)
                or not isinstance(photo['id'], int) or photo['id'] <= 0):
            raise ValueError('Invalid GitHub owner thumbnail')
        photos[owner.lower()] = f"data:image/{mime};base64," + photo['image']
    return {'skills': refs, 'dates': dates, 'avatars': photos, 'avatar_pending': {k.lower(): v for k,v in pending.items()}, **projects}


def source_script(core):
    return (read(HERE / 'source-strip.js').replace('/*__REFERENCES__*/[]', inline(reference_rows(core)))
            .replace('/*__CREDITS__*/{}', inline(skill_sources(core))))


def prompt_studio(core, vea):
    import vea_prompt
    folder = HERE / 'prompt_studio'
    labels = load(folder / 'id.json')
    briefs = {key: brief for key, _, _, brief in chat.examples()}
    reg = load(core / 'registry/prompt-sources.json')
    graph = vea.graph()
    if set(labels) != set(graph) - {'memory'} or set(HOSTS) - {''} != set(vea_prompt.GUIDANCE):
        raise ValueError('Public prompts or host labels need review')
    legal = {}
    for name in ('LICENSE', 'NOTICE', 'LICENSE-APACHE-2.0'):
        legal[name] = read(core / name)
    for path in sorted((core / 'skills').glob('*/*')):
        if path.parent.name in labels and path.name in ('LICENSE', 'NOTICE'):
            legal[path.relative_to(core).as_posix()] = read(path)
    # Intern repeated sections so all combinations can be used with no server.
    strings = {}
    def intern(s):
        return strings.setdefault(s, len(strings))
    db = {}
    for key, label in labels.items():
        templates = {}
        for host in HOSTS:
            row = vea.materialize([key], '', [], host)[0]
            variants = {}
            for fmt in ('', 'json', 'html', 'srt'):
                result = vea_prompt.template(row, graph[key]['output'], host, fmt)
                sections = result['instructions'].split('\n\n')
                variants[fmt] = [[intern(t) for t in sections], intern(result['input'])]
            templates[host] = variants
        db[key] = dict(label, brief=briefs[key], refs=reg['skills'][key], templates=templates)
    data = dict(db=db, names=HOSTS, sources=reg['sources'], refs=reg['profiles'],
                common=reg['common'], strings=list(strings), legal=legal)
    return shell.render('prompt-studio', 'prompt_studio/template.html', 'prompt_studio/style.css', loading='Memuat Studio…',
                        DATA=inline(data), STRIP=source_script(core), CHECK=read(folder / 'check.js'), APP=read(folder / 'app.js'))


def public_results(evidence):
    """Use the same published observations and aggregates as the existing results explorer."""
    def pick(row, keys):
        return {k: row[k] for k in keys.split()}
    base = HERE.parent / 'evals/v3_3'
    texts = {}
    for key, treatment, task, text in load(base / 'outputs.json'):
        model = 'deepseek-' + key if key in ('1017', '1214') else key
        arm = {'guide': 'guide', 'none': 'plain'}[treatment]
        texts[(model + '-' + arm, task)] = text
    result = {}
    for key in ('three-files', 'guides', 'rona', 'mcp', 'routing', 'planner'):
        study = evidence['studies'][key]
        view = pick(study, 'id title kind question summary publishedAt notes limits')
        view['sources'] = [dict(s, url=s['url'].replace('/main/', '/' + EVIDENCE_REF + '/'))
                           for s in study['sources']]
        view['variants'] = [pick(r, 'id label modelKey condition modelLabel') for r in study['variants']]
        view['obs'] = []
        for record in study['observations']:
            obs = pick(record, 'variantId taskId elapsedMs volume checksPassed checksTotal checks')
            if key == 'three-files':
                obs['text'] = texts.pop((obs['variantId'], obs['taskId']))
            view['obs'].append(obs)
        view['agg'] = [pick(r, 'id variantId taskId n values missingReasons') for r in study['aggregates']]
        view['tasks'] = study['tasks']
        result[key] = view
    if texts:
        raise ValueError('Unexpected public output outside the three-file pilot')
    return dict(study=result, tasks=load(base / 'tasks.json'), news=evidence['changes'][:7])


def leaderboard(core, evidence):
    folder = HERE / 'overview'
    script = read(folder / 'leaderboard.js').replace('/*__DATA__*/{}', inline(public_results(evidence)))
    return shell.render('leaderboard', 'overview/template.html', 'overview/leaderboard.css', loading='Loading leaderboard…',
                        STRIP=source_script(core), LEGACY=read(HERE / 'library/legacy.js'), OVERVIEW=script)
