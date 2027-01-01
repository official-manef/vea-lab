"""Build the client-only views from approved, local VEA sources."""
import base64
import hashlib
import chat
import shell
from discovery import CORE as CORE_REPOSITORY
from vercel_build import CORE as CORE_REVISION
import json
import re
from datetime import date, datetime
from pathlib import Path
from urllib.parse import urlsplit

HERE = Path(__file__).resolve().parent
PUBLIC_CORE_GRAPH = '1f3fca7cd5c487ac864eb01e397de4f24fd23c678fc5da089626a7799599f4af'
PUBLIC_SOURCE_REGISTRY_SHA256 = '1eb3a3d8b7346fc8e3c15ec9c77e2fadc15f06cbb38344f6d9cb4b93c9183bc1'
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


def review_day(source):
    """An extension is a later review of the registered revision, not a fresh HEAD check."""
    accessed = date.fromisoformat(source['access_date'])
    reviewed = date.fromisoformat(source.get('review_extended_utc', source['access_date']))
    if reviewed < accessed:
        raise ValueError('Review predates initial access for ' + source['id'])
    return reviewed.isoformat()


def review_pin(source, override=None, *, skill=None):
    """Resolve the exact revision, dates and license used in a Core adaptation."""
    if override is None:
        rev = source['review_revision']
        committed = source['review_commit_date']
        reviewed = review_day(source)
        license_url = source.get('review_license_evidence', source['license_evidence'])
        files = source['audited_files']
    else:
        rev, committed = override['revision'], override['commit_date']
        reviewed = date.fromisoformat(override['reviewed_utc']).isoformat()
        license_url, files = override['license_evidence'], override['audited_files']
    # Core skills/reincarnation/NOTICE narrows the two audited directories to one.
    if (skill, source['id']) == ('reincarnation', 'anthropics-skills'):
        license_url = f"{source['canonical_url']}/blob/{rev}/skills/frontend-design/LICENSE.txt"
    day = datetime.fromisoformat(committed.replace('Z', '+00:00')).date()
    if (source['rights_status'] != 'permitted_adapt' or not re.fullmatch('[0-9a-f]{40}', rev)
            or day > date.fromisoformat(reviewed)):
        raise ValueError('Invalid adaptation reference for ' + source['id'])
    prefix = source['canonical_url'] + '/blob/' + rev + '/'
    path = license_url.removeprefix(prefix)
    if (not license_url.startswith(prefix) or not re.fullmatch(r'(?:.+/)?LICENSE(?:[.][\w-]+)?', path)
            or path not in files or files[path] != source['audited_files'].get(path)):
        raise ValueError('License evidence does not match the audited pin for ' + source['id'])
    return dict(revision=rev, commit_date=day.isoformat(), reviewed_utc=reviewed, license_evidence=license_url)


def source_catalog(core):
    """Resolve all skill pins against the independent Core audit, including local Memory."""
    current_registry = (core / 'registry/sources.json').read_bytes()
    if hashlib.sha256(current_registry).hexdigest() != PUBLIC_SOURCE_REGISTRY_SHA256:
        raise ValueError('Use the reviewed Core source registry, not the historical Lab register')
    registry = json.loads(current_registry)
    sources = {s['id']: s for s in registry['sources']}
    audit = load(core / 'registry/skill-audit.json')
    if len(sources) != registry['counts']['total'] or sources.keys() != audit['sources'].keys():
        raise ValueError('Incomplete source audit')
    for ref, source in sources.items():
        row = audit['sources'][ref]
        if (row['revision'] != source.get('review_revision', source['revision'])
                or row['rights'] != source['rights_status'] or row['license'] != source['license']):
            raise ValueError('Source audit mismatch for ' + ref)
    adapters = load(core / 'registry/adaptations.json')
    if not adapters.keys() == load(core / 'catalog.json').keys() == audit['skills'].keys():
        raise ValueError('Incomplete skill attribution')
    pins = {}
    for key, adapter in adapters.items():
        refs, overrides = adapter['sources'], adapter.get('pins', {})
        if not refs or len(set(refs)) != len(refs) or not overrides.keys() <= set(refs) <= sources.keys():
            raise ValueError('Invalid adaptation sources for ' + key)
        pins[key] = {ref: review_pin(sources[ref], overrides.get(ref), skill=key) for ref in refs}
        revisions = {ref: pin['revision'] for ref, pin in pins[key].items()}
        if revisions != audit['skills'][key]['upstream']:
            raise ValueError('Skill audit mismatch for ' + key)
    return sources, pins


def reference_rows(core):
    registry, pins = source_catalog(core)
    docs = load(core / 'registry/prompt-sources.json')
    if docs['use'] != 'reference_only':
        raise ValueError('Review the documentation usage policy')
    allowed = {'permitted_adapt', 'permitted_reference_only', 'blocked_unclear_rights', 'blocked_restrictive'}
    groups = {'skill': [], 'method': [], 'prompt': []}
    reviewed_by = {}
    for mapping in pins.values():
        for source_id, pin in mapping.items():
            reviewed_by[source_id] = max(reviewed_by.get(source_id, ''), pin['reviewed_utc'])
    for record in registry.values():
        url = record['canonical_url']
        kind = 'skill' if record['kind'] == 'skill_repo' else 'method'
        name = (urlsplit(url).path.strip('/') if urlsplit(url).hostname == 'github.com'
                else record['id'].replace('-', ' ').title())
        reviewed = max(review_day(record), reviewed_by.get(record['id'], ''))
        groups[kind].append([kind, name, url, record['rights_status'], reviewed])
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
    if len(urls) != len(registry) + len(docs['sources']):
        raise ValueError('Incomplete source list')
    return rows


def skill_sources(core):
    registry, pins = source_catalog(core)
    refs, dates = {}, {}
    for key, mapping in sorted(pins.items()):
        rows = []
        for ref, pin in mapping.items():
            url = registry[ref]['canonical_url']
            rev = pin['revision']
            dates.setdefault(key, {})[rev] = [pin['reviewed_utc'], pin['commit_date']]
            match = re.fullmatch(r'https://github\.com/([A-Za-z0-9-]{1,39})/([A-Za-z0-9_.-]+)', url)
            if not match:
                raise ValueError('Invalid adaptation reference: ' + ref)
            owner, repo = match.groups()
            rows.append([owner, repo, rev])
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
            if key == 'reincarnation':
                # Copied prompts and standalone downloads have no sibling files.
                prefix = f'{CORE_REPOSITORY}/blob/{CORE_REVISION}/skills/{key}/references/'
                for filename in graph[key]['references']:
                    row['content'] = row['content'].replace(
                        f'](references/{filename})', f']({prefix}{filename})')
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
