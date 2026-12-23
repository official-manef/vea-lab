"""Build /prompts from the frozen Field 1 briefs, with the skills each one uses."""
from html import escape

import shell
from public_views import read

HERE = shell.HERE / 'prompts'


def card(task, skills):
    route = task['route']
    steps = ''.join(f'<li data-ids="{escape(" + ".join(stage))}">'
                    + ' + '.join(f'<a href="/#skills/{key}">{escape(skills[key]["title"])}</a>' for key in stage) + '</li>'
                    for stage in route['stages'])
    checks = ''.join(f'<li>{escape(check)}</li>' for check in task['checks'])
    return f"""<article class="brief" id="{task['id']}" data-kind="{task['field']}">
<span class="kind">{escape(task['field'])}</span><h2>{escape(task['title'])}</h2>
<p lang="en">{escape(task['en'])}</p><p lang="id">{escape(task['idn'])}</p>
<div class="buttons"><button class="copy" type="button" data-copy="brief" hidden>Copy brief</button><button class="copy" type="button" data-copy="skills" hidden>Copy with skills</button></div>
<details><summary>Skills and checks</summary><p>{escape(route['reason'])}</p><h3>Skills in order</h3><ol>{steps}</ol><h3>Accept the result when</h3><ul>{checks}</ul></details>
</article>"""


def write(out, prompts, skills, facts):
    fields = list(dict.fromkeys(p['field'] for p in prompts))
    page = shell.render('prompts', 'prompts/template.html', 'prompts/style.css', facts=facts, COUNT=str(len(prompts)), FIELDS=str(len(fields)),
                        BUTTONS=''.join(f'<button aria-pressed="false" data-field="{f}">{f}</button>' for f in fields),
                        CARDS='\n'.join(card(p, skills) for p in prompts), APP=read(HERE / 'app.js'))
    (out / 'prompts.html').write_text(page, encoding='utf8')
