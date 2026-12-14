"""About:blank/offline Douban DOM simulation. Tests tab-isolated draft logic and fields.
Real network navigation and origin-specific sessionStorage are mocked (no site access).
"""
from playwright.sync_api import sync_playwright
from pathlib import Path
import json
p=Path(__file__).resolve().parents[1]
mapper=(p/'genre_mapper.js').read_text()
content=(p/'content.js').read_text()
content=content.replace('return location.hostname === "music.douban.com" && location.pathname.includes("/new_subject");','return true;')
assert 'return true;' in content
step2='''<div class="basic"></div><div class="basic"></div><div class="basic"></div>
<div class="item basic"><input id="p_27" /></div>
<div class="item basic"><input id="p_51" /></div>
<div class="item basic"><label for="p_50">出版者</label><input id="p_50" /></div>
<input id="p_53" /><div class="item list musicians" id="artists"><input name="p_48" class="input_basic" />
<button id="add-performer" onclick="let i=document.createElement('input');i.name='p_48';i.className='input_basic';document.getElementById('artists').insertBefore(i,this)">Add performer</button></div>
<div class="item text section"><textarea id="tracks"></textarea></div>
<div class="item text section"><textarea id="description"></textarea></div>
<label class="selected" id="genrebtn"></label><label class="selected" id="typebtn"></label><label class="selected" id="mediabtn"></label>
<div class="sub" onclick="this.dataset.picked='1'">Rap 说唱</div><div class="sub" onclick="this.dataset.picked='1'">Electronic 电子</div>
<div class="sub" onclick="this.dataset.picked='1'">专辑</div><div class="sub" onclick="this.dataset.picked='1'">数字</div>
<textarea name="p_152_other"></textarea>'''
step1='''<div class="basic"></div><div class="basic"></div><input id="p_title"><input id="uid">
<button class="btn-link" id="next">Next</button><button class="submit" id="submit">Next2</button>'''
drafts={
 'alpha-draft-001': dict(draftId='alpha-draft-001',source='bandcamp',album='Alpha Album',barcode='',artists=[dict(name='Alpha Artist',creditedAs='Alpha Artist',url=''),dict(name='Second Artist',creditedAs='Second Artist',url='')],label='Self-Released',labelIsDefault=True,date='2026-11-10',genreCategory='Hip Hop',releaseType='Album',media='Digital',tracks='1. Alpha',description='Description A',url='https://artist.bandcamp.com/album/alpha'),
 'gamma-draft-003': dict(draftId='gamma-draft-003',source='bandcamp',album='Gamma Album',barcode='',artists=[dict(name='Gamma Artist',creditedAs='Gamma Artist',url='')],label='',date='2026-11-10',genreCategory='Hip Hop',releaseType='Album',media='Digital',tracks='1. Gamma',description='Description C',url='https://artist.bandcamp.com/album/gamma'),
 'beta-draft-002': dict(draftId='beta-draft-002',source='discogs',album='Beta Album',barcode='',artists=[dict(name='Beta Artist',creditedAs='Beta Artist',url='')],label='Beta Label',date='2025-09-01',genreCategory='Electronic',releaseType='Album',media='Digital',tracks='1. Beta',description='Description B',url='https://www.discogs.com/release/123-beta'),
 'delta-draft-004': dict(draftId='delta-draft-004',source='discogs',album='Delta Album',barcode='',artists=[dict(name='Delta Artist',creditedAs='Delta Artist',url='')],label='',date='2025-09-01',genreCategory='Electronic',releaseType='Album',media='Digital',tracks='1. Delta',description='Description D',url='https://www.discogs.com/master/1352989')
}
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for id,draft in drafts.items():
  page=browser.new_page()
  page.on('pageerror',lambda err:print('PAGE JS ERROR:',err))
  page.goto('about:blank#d2d='+id)
  page.set_content('<html><head></head><body>'+step1+'</body></html>')
  mock='''() => {
   const store={}; const ls={};
   Object.defineProperty(window,'sessionStorage',{configurable:true,value:{getItem:k=>store[k]||null,setItem:(k,v)=>{store[k]=v},removeItem:k=>{delete store[k]}}});
   Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:k=>ls[k]||null,setItem:(k,v)=>{ls[k]=v},removeItem:k=>{delete ls[k]}}});
   window.chrome = window.chrome || {};
   window.__drafts = JSON.parse(document.querySelector('#test-drafts').textContent);
   window.chrome.runtime={lastError:undefined,sendMessage(msg,cb){
    if(msg.type==='GET_DRAFT')cb({ok:true,draft:window.__drafts[msg.draftId]||null});
    else if(msg.type==='CLEAR_DRAFT'){window.__clearedDraftId=msg.draftId;cb({ok:true});}
    else cb({ok:false});
   }};
   document.querySelector('#next').addEventListener('click',()=>{document.body.innerHTML=window.__step2; window.__nextClicked=true;});
  }'''
  page.evaluate('document.body.insertAdjacentHTML("beforeend",`<script type="application/json" id="test-drafts"></script>`);document.querySelector("#test-drafts").textContent=JSON.stringify('+json.dumps(drafts)+');window.__step2='+json.dumps(step2)+';')
  page.evaluate(mock)
  page.add_script_tag(content=mapper);page.add_script_tag(content=content)
  page.wait_for_function('window.__nextClicked===true')
  # Explicitly execute the entrypoint on fixture step2 (real site normally navigates).
  page.add_script_tag(content=content)
  page.wait_for_function('document.querySelector("#p_50").value !== ""')
  page.wait_for_function('window.__clearedDraftId !== undefined')
  got=page.evaluate('''() => ({ album:document.querySelector('#p_27').value,publisher:document.querySelector('#p_50').value,
    artists:Array.from(document.querySelectorAll('#artists input')).map(x=>x.value),tracks:document.querySelector('#tracks').value,
    ref:document.querySelector('[name="p_152_other"]').value, active:sessionStorage.getItem('D2D_ACTIVE_DRAFT_ID'),
    cleared:window.__clearedDraftId, picked:Array.from(document.querySelectorAll('.sub')).filter(x=>x.dataset.picked==='1').map(x=>x.textContent.trim()) })''')
  assert got['album']==draft['album'],got
  assert got['publisher']==(draft['label'] or 'Self-Released'),got
  assert got['artists']==[x['name'] for x in draft['artists']],got
  assert got['tracks']==draft['tracks'],got
  assert got['ref']==draft['url'],got
  assert got['active']==id,got
  assert got['cleared']==id,got
  assert any(('Rap' in x if draft['source']=='bandcamp' else 'Electronic' in x) for x in got['picked']),got
  print(f"Douban simulated two-step {draft['source']} {id}: PASS")
  page.close()
 browser.close()
