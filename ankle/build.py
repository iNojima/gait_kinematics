"""npm i mp4box esbuild のあと: python build.py  → ankle-gait.html（PC用）と ../docs/ankle/（iPad用。GitHub Pagesで配信）"""
import subprocess,pathlib,shutil,os
R=pathlib.Path(__file__).parent;S=R/'src'
nm=pathlib.Path(os.environ.get('NODE_MODULES',R/'node_modules'))
js=subprocess.run([nm/'.bin'/'esbuild',S/'app.js','--bundle','--format=iife','--minify-whitespace','--target=chrome110','--charset=utf8','--log-level=error'],capture_output=True,text=True,check=True,env={**os.environ,'NODE_PATH':str(nm)}).stdout
h=(S/'index.html').read_text('utf-8').replace('/*CSS*/',(S/'style.css').read_text('utf-8')).replace('/*APP*/',js.replace('</script','<\\/script'))
(R/'ankle-gait.html').write_text(h,'utf-8');print(len(h))
import json,hashlib
O=R.parent/'docs'/'ankle';shutil.rmtree(O,ignore_errors=True);O.mkdir(parents=True)
w=h.replace("img-src data: blob:;","img-src 'self' data: blob:; worker-src 'self'; manifest-src 'self';").replace('<!--HEAD-->','<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon-180.png"><link rel="icon" href="icon-192.png"><meta name="theme-color" content="#0b6477"><meta name="apple-mobile-web-app-title" content="足関節計測"><meta name="mobile-web-app-capable" content="yes"><meta name="robots" content="noindex">').replace('</main><script>','</main><script>window.__WEB=1</script><script>')
assert '__WEB=1' in w and "worker-src 'self'" in w
(O/'index.html').write_text(w,'utf-8')
(O/'manifest.webmanifest').write_text(json.dumps({'name':'足関節 蹴り出し計測','short_name':'足関節計測','lang':'ja','start_url':'./','scope':'./','display':'standalone','background_color':'#eef2f3','theme_color':'#0b6477','icons':[{'src':f'icon-{z}.png','sizes':f'{z}x{z}','type':'image/png'} for z in(192,512)]},ensure_ascii=False),'utf-8')
for n in('icon-180.png','icon-192.png','icon-512.png','sw.js'): shutil.copy(S/n,O)
shutil.copy(R/'LICENSE-mp4box.txt',O)
print([(p.name,p.stat().st_size) for p in O.iterdir()])
