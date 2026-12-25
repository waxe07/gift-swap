"""Downloads the gifts of the prototype from the open library cdn.changes.tg and shrinks them. Run: python3 fetch_gifts.py"""
import gzip, io, os, subprocess, urllib.parse
from PIL import Image

CDN = 'https://cdn.changes.tg/gifts'
# file: gift, model, symbol. Backdrops and numbers are in src/gifts.ts.
GIFTS = {
    'helmet': ('Neko Helmet', 'Tokyo Sunset', 'Paw'),
    'bear': ('Toy Bear', 'Diamond', 'Balloon'),
    'shard': ('Astral Shard', 'Tourmaline', 'Diamond'),
    'cat': ('Scared Cat', 'Celestia', 'Ghost'),
    'peach': ('Precious Peach', 'Iridescent', 'Cherry'),
    'lamp': ('Genie Lamp', 'Goldfish', 'Coin'),
    'phoenix': ('Heroic Helmet', 'Phoenix', 'Sword'),
    'candle': ('Eternal Candle', 'Iceberg', 'Moon'),
}

def get(kind, gift, name, folder='png', ending='png'):
    url = f'{CDN}/{kind}/{urllib.parse.quote(gift)}/{folder}/{urllib.parse.quote(name)}.{ending}'
    return subprocess.run(['curl', '-sSf', url], check=True, capture_output=True).stdout

def picture(kind, gift, name, size):
    return Image.open(io.BytesIO(get(kind, gift, name))).convert('RGBA').resize((size, size), Image.LANCZOS)

os.makedirs('assets/gifts', exist_ok=True)
for file, (gift, model, symbol) in GIFTS.items():
    picture('models', gift, model, 160).save(f'assets/gifts/{file}.webp', quality=88, method=6)
    picture('patterns', gift, symbol, 96).save(f'assets/gifts/{file}-symbol.webp', quality=80, method=6)
    # The animation of the gift. Packed as .tgs, a tenth of the size of the same .json.
    with open(f'assets/gifts/{file}.tgs', 'wb') as out:
        out.write(gzip.compress(get('models', gift, model, 'lottie', 'json'), 9, mtime=0))
    print(file, os.path.getsize(f'assets/gifts/{file}.tgs') // 1024, 'KB')
