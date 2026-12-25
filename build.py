"""Build the Worker page and static assets from public template inputs."""
import base64
import hashlib
import html
import json
import re
from pathlib import Path
from shutil import copyfile, rmtree

config = json.loads(Path('family.config.json').read_text(encoding='utf-8'))
for field in ('siteTitle', 'familyName', 'intro'):
    if not isinstance(config[field], str) or (field != 'intro' and not config[field].strip()):
        raise ValueError(f'Expected text for {field}')
for flag in ('sampleData', 'research'):
    if not isinstance(config['features'][flag], bool):
        raise ValueError(f'Expected a boolean for {flag}')
if 'sides' in config:
    if not isinstance(config['sides'], dict) or set(config['sides']) != {'paternal', 'maternal'}:
        raise ValueError('Expected paternal and maternal in sides')
    for side, names in config['sides'].items():
        if not isinstance(names, dict):
            raise ValueError(f'Expected label and title for sides.{side}')
        for field in {'label', 'title'} | (names.keys() & {'surname'}):
            if not isinstance(names.get(field), str) or not names[field].strip():
                raise ValueError(f'Expected text for sides.{side}.{field}')

styles = Path('app/style.css').read_text(encoding='utf-8')
for mode, selector in [('light', ':root'), ('dark', ':root[data-theme=dark]')]:
    rules = []
    for colour, prop in [('primary', '--pine'), ('accent', '--accent'), ('background', '--base')]:
        value = config['theme'][mode][colour]
        if not isinstance(value, str) or not re.fullmatch(r'#[0-9a-fA-F]{6}', value):
            raise ValueError(f'Expected a hex colour for {mode}.{colour}')
        rules.append(f'{prop}:{value}')
    styles += '\n' + selector + '{' + ';'.join(rules) + '}'

def js(value):
    return json.dumps(value, ensure_ascii=True).replace('<', '\\u003c')

modules = ('app/model', 'app/ui', 'app/edit', 'app/manage', 'ged', 'layouts', 'sides', 'chart', 'records', 'browse', 'stories', 'triage', 'app/events')
code = 'const siteConfig = ' + js(config) + ';\n' + '\n;\n'.join(
    Path(module + '.js').read_text(encoding='utf-8') for module in modules
)
digest = base64.b64encode(hashlib.sha256(code.encode()).digest()).decode()
page = Path('app/page.html').read_text(encoding='utf-8')
replacements = {
    '@TITLE@': html.escape(config['siteTitle']),
    '@FAMILY_NAME@': html.escape(config['familyName']),
    '@THEME_COLOR@': config['theme']['light']['primary'],
    '/*STYLE*/': styles,
    '/*CODE*/': code,
    '<!--MANIFEST-->': '<link rel="manifest" crossorigin="use-credentials" href="/manifest.webmanifest"><link rel="icon" href="/icon.svg">',
}
page = re.sub('|'.join(map(re.escape, replacements)), lambda m: replacements[m[0]], page)

assets = Path('dist/client')
if assets.exists():
    rmtree(assets)
assets.mkdir(parents=True, exist_ok=True)
manifest = json.loads(Path('assets/manifest.webmanifest').read_text(encoding='utf-8'))
manifest.update(name=config['siteTitle'], short_name=config['familyName'],
                theme_color=config['theme']['light']['primary'],
                background_color=config['theme']['light']['background'])
(assets / 'manifest.webmanifest').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
copyfile('assets/icon.svg', assets / 'icon.svg')
Path('dist/site.js').write_text(
    f'export const page = {js(page)};\nexport const scriptHash = {js(digest)};\n'
    f'export const sampleData = {js(config["features"]["sampleData"])};\n', encoding='utf-8'
)
