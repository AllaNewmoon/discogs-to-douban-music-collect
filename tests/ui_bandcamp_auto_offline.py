"""Offline DOM fixtures for one-click Bandcamp. No live Bandcamp requests.
Requires chromium and playwright. Intercepts navigation solely inside local fixture.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json,html
p=Path(__file__).resolve().parents[1]
mapper=(p/'genre_mapper.js').read_text()
paste=(p/'bandcamp_paste_parser.js').read_text()
parser=(p/'bandcamp_page_parser.js').read_text()
auto=(p/'bandcamp_auto.js').read_text().replace('location.assign(`https://music.douban.com/new_subject#d2d=${result.draftId}`);','window.__navigate(`https://music.douban.com/new_subject#d2d=${result.draftId}`);').replace("location.assign('https://music.douban.com/subject_search?cat=1003&search_text=' + encodeURIComponent(q));", "window.__navigate('https://music.douban.com/subject_search?cat=1003&search_text=' + encodeURIComponent(q));")
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for kind in ['album','track']:
  ctx=browser.new_context()
  page=ctx.new_page()
  page.goto('https://test.bandcamp.com/'+kind+'/test-record',wait_until='domcontentloaded') if False else None
  # Running under about:blank: only replace hostname guard for controlled offline fixture.
  page.goto('about:blank')
  page.set_default_timeout(5000)
  auto_test=auto.replace('if (!/(?:^|\\.)bandcamp\\.com$/i.test(location.hostname)) return;','')
  auto_test=auto_test.replace('const kindMatch = location.pathname.match(/^\\/(album|track)\\/[^/]+\\/?$/i);', 'const kindMatch = ["", "'+kind+'"];')
  album='Fixture Album' if kind=='album' else 'Second Beat'
  info=dict(current=dict(title=album,artist='Bandcamp Artist',release_date='2024-02-29'),trackinfo=[dict(track_num=1,title='First Beat',duration=122.2),dict(track_num=2,title='Second Beat',duration=151.9)])
  credits_html='released February 29, 2024<br/>Label: Sample Records' if kind=='album' else 'released February 29, 2024'
  markup=f'''<div id="name-section"><h2 class="trackTitle">{album}</h2><h3>by <span><a>Bandcamp Artist</a></span></h3></div>
<div class="tralbum-tags"><a class="tag" href="/tag/jazz">jazz</a><a class="tag" href="/tag/hip-hop">hip-hop</a></div>
<div class="tralbum-credits">{credits_html}</div>
<div class="buyItemDigital">Digital Album</div><div class="tralbum-about">Short album note</div>
<meta property="og:image" content="https://f4.bcbits.com/img/a1234_10.jpg" />
<div id="tralbumArt"><img src="https://f4.bcbits.com/img/a1234_2.jpg"/></div>
<div data-tralbum="{html.escape(json.dumps(info))}"></div>'''
  page.set_content('<!doctype html><html><head></head><body>'+markup+'</body></html>',wait_until='domcontentloaded')
  page.evaluate('''() => {window.__saved=[];window.__calls=[];window.__navigate=u=>window.__url=u;
    window.chrome={runtime:{lastError:null,sendMessage(msg,cb){window.__calls.push(msg);if(msg.type==='SAVE_DRAFT'){window.__saved.push(msg.draft);cb({ok:true,draftId:'sample-draft-123'});}else if(msg.type==='DOWNLOAD_COVER'){cb({ok:true,downloadId:42});}else cb({ok:false});}}};}''')
  page.add_script_tag(content=mapper);page.add_script_tag(content=paste);page.add_script_tag(content=parser);page.add_script_tag(content=auto_test)
  assert page.locator('#d2d-bc-collect-btn').count()==1
  assert page.locator('#d2d-bc-search-btn').count()==1
  assert page.locator('#d2d-bc-overlay').count()==0
  # Search is direct, no modal and no extra tab.
  page.locator('#d2d-bc-search-btn').click()
  search_url=page.evaluate('window.__url')
  assert 'subject_search' in search_url and 'Fixture' in search_url if kind=='album' else 'Second' in search_url
  page.evaluate('window.__url=null')
  page.locator('#d2d-bc-collect-btn').click()
  page.wait_for_function('Boolean(window.__url && window.__url.includes("new_subject"))')
  got=page.evaluate('''() => ({draft:window.__saved[0],url:window.__url,calls:window.__calls})''')
  draft=got['draft']
  assert draft['source']=='bandcamp' and draft['album']==album,got
  assert draft['artists'][0]['name']=='Bandcamp Artist',got
  assert draft['firstTag']=='jazz' and draft['genreCategory']=='Jazz',got
  assert draft['date']=='2024-02-29',got
  assert draft['label']==('Sample Records' if kind=='album' else 'Self-Released'),got
  assert draft['labelIsDefault']==(kind=='track'),got
  assert draft['media']=='Digital' and draft['imgUrl']=='https://f4.bcbits.com/img/a1234_10.jpg',got
  assert [call['type'] for call in got['calls']]==['DOWNLOAD_COVER','SAVE_DRAFT'],got
  assert got['calls'][0]['url']=='https://f4.bcbits.com/img/a1234_10.jpg',got
  assert got['calls'][0]['filename']=='Fixture Album - Bandcamp Artist.jpg' if kind=='album' else got['calls'][0]['filename']=='Second Beat - Bandcamp Artist.jpg',got
  assert draft['coverDownloadRequested'] is True and draft['coverDownloadFilename']==got['calls'][0]['filename'],got
  assert ('1. First Beat 2:02' in draft['tracks']) == (kind=='album'),got
  assert ('1. Second Beat 2:32' in draft['tracks']) == (kind=='track'),got
  assert draft['releaseType']==('Album' if kind=='album' else 'Single'),got
  assert got['url']=='https://music.douban.com/new_subject#d2d=sample-draft-123',got
  assert page.locator('#d2d-bc-overlay').count()==0
  if kind=='track':
   # Failed download must not block the navigation or discard the label fallback.
   page.evaluate('''() => {
     window.__saved=[];window.__calls=[];window.__url=null;
     window.chrome.runtime.sendMessage=(msg,cb)=>{
       window.__calls.push(msg);
       if(msg.type==='DOWNLOAD_COVER')cb({ok:false,error:'offline download blocked'});
       else if(msg.type==='SAVE_DRAFT'){window.__saved.push(msg.draft);cb({ok:true,draftId:'failed-cover-case'});}
     };
   }''')
   page.locator('#d2d-bc-collect-btn').click()
   page.wait_for_function('Boolean(window.__url && window.__url.includes("new_subject"))')
   result=page.evaluate('''() => ({draft:window.__saved[0],url:window.__url,calls:window.__calls})''')
   assert result['draft']['coverDownloadError']=='offline download blocked',result
   assert result['draft']['label']=='Self-Released',result
   assert result['url'].endswith('#d2d=failed-cover-case'),result
   assert [c['type'] for c in result['calls']]==['DOWNLOAD_COVER','SAVE_DRAFT'],result
   print('Bandcamp failed-cover recovery: PASS')
  print(f'Bandcamp {kind} one-click DOM fixture: PASS')
  ctx.close()
 browser.close()
