"""Build the client-only views from approved, local VEA sources."""
import base64
import discovery
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

HERE = Path(__file__).resolve().parent
PUBLIC_CORE_GRAPH = '1363049a183c08e9a993ffd421248ec5acc8801d79b01d3e96f6cb0bd6193fec'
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
    """Keep the old field protocol and plan IDs pinned. Only guide bodies changed."""
    if engine.digest(graph) != PUBLIC_CORE_GRAPH:
        raise ValueError('Use the reviewed VEA prompt-guidance checkout documented in README')
    old = load(HERE / 'published-guides.json')
    if old.keys() != graph.keys() or any(set(v) != {'cost', 'sha256'} for v in old.values()):
        raise ValueError('Unexpected guide snapshot')
    archived = {key: dict(row, **old[key]) for key, row in graph.items()}
    if engine.digest(archived) != expected:
        raise ValueError('Historical graph does not match the published evidence')
    return archived


def reference_rows(core):
    registry = load(core / 'registry/sources.json')
    if registry != load(HERE.parent / 'registry/sources.json'):
        raise ValueError('The public source registers differ')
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
    if set(avatars) != owners:
        raise ValueError('Missing or unused GitHub portraits')
    photos = {}
    for owner, photo in avatars.items():
        content = base64.b64decode(photo['image'], validate=True)
        mime = ('png' if content.startswith(b'\x89PNG\r\n\x1a\n') else
                'jpeg' if content.startswith(b'\xff\xd8\xff') else None)
        if (not mime or len(content) > 24576 or photo['size'] not in (40, 48, 64, 96)
                or not isinstance(photo['id'], int) or photo['id'] <= 0):
            raise ValueError('Invalid GitHub owner thumbnail')
        photos[owner.lower()] = f"data:image/{mime};base64," + photo['image']
    return {'skills': refs, 'dates': dates, 'avatars': photos, **projects}


def source_script(core):
    return (read(HERE / 'source-strip.js').replace('/*__REFERENCES__*/[]', inline(reference_rows(core)))
            .replace('/*__CREDITS__*/{}', inline(skill_sources(core))))


def prompt_studio(core, vea, strip):
    import vea_prompt
    folder = HERE / 'prompt_studio'
    labels = load(folder / 'id.json')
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
        db[key] = dict(label, refs=reg['skills'][key], templates=templates)
    data = dict(db=db, names=HOSTS, sources=reg['sources'], refs=reg['profiles'],
                common=reg['common'], strings=list(strings), legal=legal)
    return (read(folder / 'template.html').replace('%%ICON%%', discovery.ICON).replace('/*__DATA__*/', inline(data))
            .replace('%%STRIP%%', strip))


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


def overview(evidence, strip, *, home=False):
    # Keep the standalone preview unindexed. The public root owns the social
    # metadata, canonical URL, author and links accessible without JavaScript.
    meta = discovery.head('') if home else discovery.ICON + """<title>VEA Lab Leaderboard — Model and guide results</title>
<link rel="canonical" href="https://vea.manef.dev/leaderboard"><meta name="robots" content="noindex,follow">
<meta name="description" content="Compare VEA pilot results, inspect paired outputs and explore the published guide, routing and transport tests.">"""
    summary = f"""<section class="wrap" id="planner-help">
<h1>Measuring AI with <em>agent skills</em></h1>
<p>Compare AI models with and without VEA skill guides in our pilot studies.</p>
<p><a href="/benchmarks">See benchmarks</a> · <a href="/pilot">Test VEA with your team</a></p>
<p>{discovery.LINKS}</p>
<p><a href="/planner">Workflow planner</a> · <a href="/prompt-studio">Prompt Studio</a></p>
</section>""" if home else ''
    byline = 'By ' + discovery.BYLINE + discovery.support_link() if home else ''
    folder = HERE / 'overview'
    css = read(folder / 'leaderboard.css')
    for name in ('newsreader', 'newsreader-italic', 'dm-sans'):
        encoded = base64.b64encode((folder / (name + '.woff2')).read_bytes()).decode('ascii')
        css = css.replace('%%' + name + '%%', encoded)
    script = read(folder / 'leaderboard.js').replace('/*__DATA__*/{}', inline(public_results(evidence)))
    return (read(folder / 'template.html').replace('%%CSS%%', css)
            .replace('%%META%%', meta).replace('%%SUMMARY%%', summary).replace('%%BYLINE%%', byline)
            .replace('%%STRIP%%', strip).replace('%%OVERVIEW%%', script))


def compile_views(core, vea, evidence):
    strip = source_script(core)
    views = {'leaderboard.html': overview(evidence, strip),
             'prompt-studio.html': prompt_studio(core, vea, strip)}
    for name, html in views.items():
        if '%%' in html or '<vea-sources>' not in html:
            raise ValueError('Incomplete view ' + name)
    return views
