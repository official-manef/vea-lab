'use strict';
(function(root){
  const endpoint='https://openrouter.ai/api/v1/'
  const remote=['google/gemma-4-26b-a4b-it:free','nvidia/nemotron-3.5-lightning:free','recursive/flint-v1.1:free','z-ai/glm-5.3:free']
  const local=['Qwen2.5-0.5B-Instruct-q4f32_1-MLC','SmolLM2-360M-Instruct-q4f32_1-MLC']
  function compose(brief,guide,id,language='idn'){
    const note=language==='en'?
      'Apply the guide within the scope of the task. Only use facts and numbers in the brief. Never use sample data or invent checks. Follow the requested output format exactly.':
      'Gunakan panduan sesuai lingkup tugas. Gunakan fakta dan angka hanya dari brief. Jangan menyalin data contoh atau mengarang hasil pemeriksaan. Ikuti persis format keluaran yang diminta.'
    const srt=id==='vea-video-caption'&&/\bsrt\b/i.test(brief)
    const structure=language==='en'?
      'For SRT, number each cue from 1. Put HH:MM:SS,mmm --> HH:MM:SS,mmm on the next line, then the caption. Keep the supplied times, separate blocks by one blank line and omit commentary.':
      'Untuk SRT, beri setiap cue nomor berurutan mulai dari 1 di baris tersendiri. Baris kedua HH:MM:SS,mmm --> HH:MM:SS,mmm lalu teks. Pertahankan waktu dari brief, pisahkan cue dengan satu baris kosong dan hilangkan komentar.'
    return [srt?note+'\n'+structure:note,'VEA · '+id+'\n'+guide.trim(),(language==='en'?'Task':'Tugas')+'\n'+brief.trim()].join('\n\n')
  }
  function checkOutput(format,value){
    if(format==='json'){
      try{JSON.parse(value);return true}catch{return false}
    }
    if(format!=='srt')return false
    let end=-1
    const time=(h,m,s,f)=>((Number(h)*60+Number(m))*60+Number(s))*1000+Number(f)
    return value.trim().replace(/\r\n?/g,'\n').split(/\n[ \t]*\n/).every((block,i)=>{
      const [n,line,...text]=block.split('\n')
      const parts=/^(\d{2}):([0-5]\d):([0-5]\d),(\d{3}) --> (\d{2}):([0-5]\d):([0-5]\d),(\d{3})$/.exec(line)
      if(n!==String(i+1)||!parts||!text.length||text.some(s=>!s.trim()||s.includes('-->')||s.includes('```')))return false
      const start=time(...parts.slice(1,5)),last=time(...parts.slice(5))
      if(last<=start||start<end)return false
      end=last
      return true
    })
  }
  function allowed(catalog,model){
    const p=catalog?.data?.find(row=>row.id===model)?.pricing
    const zero=v=>/^(?:0|0\.0+)$/.test(String(v))
    return remote.includes(model)&&!!p&&zero(p.prompt)&&zero(p.completion)&&
      Object.values(p).every(v=>zero(v))
  }
  function workerProgram(){
    self.onmessage=async({data:{model,prompt}})=>{
      try{
        if(!self.navigator.gpu)throw Error()
        const res=await fetch('https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/lib/index.js',{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'})
        if(!res.ok)throw Error()
        const bytes=await res.arrayBuffer()
        const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')
        if(digest!=='2655840c7eb90cd8b310a3e3394a91fae30d20012fd8274e9291d688e88325b5')throw Error()
        const url=URL.createObjectURL(new Blob([bytes],{type:'text/javascript'}))
        const {CreateMLCEngine}=await import(url)
        URL.revokeObjectURL(url)
        const engine=await CreateMLCEngine(model,{initProgressCallback:r=>self.postMessage({progress:Math.round(r.progress*100)})})
        self.postMessage({generating:true})
        const result=await engine.chat.completions.create({messages:[{role:'user',content:prompt}],temperature:0,max_tokens:500})
        self.postMessage({text:result.choices[0].message.content})
      }catch{self.postMessage({error:true})}
    }
  }
  let leave=()=>{}
  const modes=['copy','online','device','connect']
  function mount(key){
    const {guides,archive}=DATA.chat
    const task=DATA.prompts.find(t=>t.id===key)
    const start=task?.manual||(Object.hasOwn(guides,key)?key:'vea-video-caption')
    let language=location.hash.split('/')[2]||''
    if(!['idn','en'].includes(language))language=navigator.language?.startsWith('id')?'idn':'en'
    const id=language==='idn',say=(a,b)=>id?b:a
    const buttons=[say('Copy prompt','Salin prompt'),say('Try online','Coba online'),say('On device','Di perangkat'),say('Connect','Hubungkan')]
    const items=Object.keys(guides).map(k=>[k,id?guides[k].label:title(k)]).sort((a,b)=>a[1].localeCompare(b[1]))
    const example=k=>id?guides[k].brief:(DATA.prompts.find(t=>t.manual===k)?.en||'Use this guide for my task. I need help with '+skills[k].description.replace(/\.$/,'')+'.')
    const open=(href,label)=>'<a class="outline" target="_blank" rel="noopener noreferrer" href="'+href+'">'+label+' ↗</a>'
    const text=say('Your brief','Brief kamu')
    const full=say('Include the guide','Sertakan panduan')
    const download=say('Download','Unduh')
    const stop=say('Stop','Hentikan')
    const note=say('Use a public skill in any chat. Start with an example or write your own brief.','Pakai skill di chat mana pun. Mulai dari contoh atau tulis tugasmu sendiri.')
    const safety=say('Use public or synthetic inputs only. Review AI output before use.','Gunakan data publik atau sintetis. Periksa jawaban AI sebelum dipakai.')
    main.innerHTML='<div class="studio" lang="'+(id?'id':'en')+'"><div class="lab-top"><div><h1>VEA Studio</h1><p>'+note+'</p></div>'+
      '<div class="seg"><button id="st-en" aria-pressed="'+!id+'">EN</button><button id="st-id" aria-pressed="'+id+'">ID</button></div></div>'+
      '<nav class="st-nav" aria-label="Studio">'+buttons.map((label,i)=>'<button data-st-mode="'+modes[i]+'" aria-pressed="'+(i===0)+'">'+label+'</button>').join('')+'</nav>'+
      '<div class="st-grid"><section class="st-editor"><label for="st-skill">Skill <small>47</small></label><select id="st-skill">'+pairs(items,start)+'</select>'+
      '<p id="st-desc"></p><div id="st-references"></div><div class="st-between"><label for="st-brief">'+text+'</label><button class="quiet" id="st-example">'+say('Use example','Pakai contoh')+'</button></div>'+
      '<textarea rows="8" id="st-brief" maxlength="10000" spellcheck="false" autocomplete="off"></textarea>'+
      '<div class="st-between"><label class="st-switch"><input type="checkbox" id="st-include" checked> '+full+'</label><small id="st-size"></small></div>'+
      '<p class="st-fine" id="st-status" role="status"></p></section>'+
      '<section class="st-panel"><div id="st-action"></div><details id="st-details"><summary>'+say('Exact prompt','Pratinjau prompt')+'</summary>'+
      '<textarea id="st-preview" readonly rows="9" aria-label="Prompt" spellcheck="false"></textarea></details>'+
      '<div id="st-result" hidden><div class="st-between"><h3>'+say('Model response','Jawaban model')+'</h3><button class="outline" id="st-save">'+download+' .txt</button></div><pre id="st-answer"></pre></div></section></div>'+
      '<details class="st-check"><summary>'+say('Check an answer · JSON or SRT','Cek jawaban · JSON atau SRT')+'</summary><p>'+say('Local format check only. Check facts, names and timing against the brief yourself.','Pemeriksaan format berjalan lokal. Cocokkan sendiri fakta, nama, dan waktu dengan brief.')+'</p>'+
      '<div class="st-between"><label for="st-format">Format</label><select id="st-format"><option value="srt">SRT</option><option value="json">JSON</option></select></div>'+
      '<textarea rows="5" autocomplete="off" spellcheck="false" id="st-review" aria-label="'+say('Answer','Jawaban')+'" placeholder="'+say('Paste your answer here','Tempel jawaban di sini')+'"></textarea><button id="st-check" class="outline">'+say('Check format','Cek format')+'</button><p id="st-verdict" role="status"></p></details>'+
      '<div class="st-foot"><p>'+safety+'</p><a href="#prompts">'+say('Explore 30 bilingual briefs','Jelajahi 30 brief dwibahasa')+' →</a></div></div>'
    const select=$('st-skill'),brief=$('st-brief'),include=$('st-include'),preview=$('st-preview'),status=$('st-status'),panel=$('st-action'),result=$('st-result')
    let mode='copy',controller,worker,deadline,serial=0,defaultBrief=task?task[language]:example(start)
    brief.value=defaultBrief
    const review=$('st-review'),verdict=$('st-verdict'),format=$('st-format')
    function inspect(){
      const ok=checkOutput(format.value,review.value)
      verdict.textContent=ok?say('Valid structure. Content has not been verified.','Struktur valid. Isi belum diverifikasi.'):format.value==='json'?say('Use valid JSON without any extra text.','Gunakan JSON valid tanpa teks tambahan.'):say('Check numbering, cue text, timestamps, blank lines and overlaps.','Periksa nomor urut, teks, format waktu, baris kosong, dan waktu yang tumpang tindih.')
    }
    $('st-check').onclick=inspect
    review.oninput=format.onchange=()=>{verdict.textContent=''}
    function reset(){
      ++serial
      clearTimeout(deadline)
      controller?.abort()
      worker?.terminate()
      controller=worker=null
      if($('st-key'))$('st-key').value=''
      if($('st-stop'))$('st-stop').hidden=true
      status.replaceChildren()
      if($('st-run')){
        $('st-run').disabled=!brief.value.trim()
        $('st-run').removeAttribute('aria-busy')
      }
    }
    leave=()=>{reset();brief.value=preview.value=review.value='';$('st-answer').textContent='';root.removeEventListener('pagehide',leave);leave=()=>{}}
    root.addEventListener('pagehide',leave)
    function linkLanguage(lang){
      if(lang===language)return
      const custom=brief.value!==defaultBrief?brief.value:null
      const enabled=include.checked,k=select.value,prev=mode,existing=review.value,existingFormat=format.value,wasOpen=review.closest('details').open
      leave()
      const slug=task&&task.manual===k?task.id:k
      history.replaceState(null,'','#studio/'+slug+'/'+lang)
      mount(slug)
      $('st-include').checked=enabled
      if(custom!==null)$('st-brief').value=custom
      $('st-brief').dispatchEvent(new Event('input'))
      document.querySelector('[data-st-mode="'+prev+'"]').click()
      $('st-review').value=existing
      $('st-format').value=existingFormat
      $('st-review').closest('details').open=wasOpen
    }
    $('st-en').onclick=()=>linkLanguage('en')
    $('st-id').onclick=()=>linkLanguage('idn')
    function update(){
      reset()
      const k=select.value,g=guides[k],b=brief.value.trim()
      preview.value=!b?'':include.checked?compose(b,g.text,k,language):b
      $('st-desc').textContent=id?g.label+' · '+k:skills[k].description
      if($('st-references').dataset.skill!==k){$('st-references').innerHTML=window.VEASourceRefs.render(k,id);$('st-references').dataset.skill=k}
      $('st-size').textContent=fmt(preview.value.length)+say(' characters',' karakter')
      status.textContent=include.checked?say('One guide included. Worked examples are removed.','Satu panduan disertakan. Contoh pengerjaan dihapus.'):say('Control · Your brief only.','Kontrol · Hanya brief kamu.')
      for(const k of ['st-copy','st-file','st-run'])if($(k))$(k).disabled=!b
      verdict.textContent=review.value=''
      format.value=/\bjson\b/i.test(b)?'json':'srt'
      result.hidden=true
      $('st-answer').textContent=''
    }
    function save(content,name){
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([content],{type:name.endsWith('.zip')?'application/zip':'text/plain;charset=utf-8'}))
      a.download=name
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),3000)
    }
    function action(next){
      reset()
      mode=next
      all('[data-st-mode]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.stMode===mode))
      const go='<div class="buttons"><button class="solid" id="st-run">'+(mode==='online'?say('Send to OpenRouter','Kirim ke OpenRouter'):say('Load & run locally','Muat & jalankan lokal'))+'</button><button class="outline" id="st-stop" hidden>'+stop+'</button></div>'
      if(mode==='copy'){
        panel.innerHTML='<h2>'+say('Paste into any chat','Tempel ke chat pilihanmu')+'</h2><p>'+say('Copy the brief with the actual instructions. No installation or API access needed. Paste it into your preferred app.','Salin brief dan isi panduan lalu tempel di aplikasi pilihanmu. Tanpa instalasi atau akses API.')+'</p><div class="buttons"><button class="solid" id="st-copy">'+buttons[0]+'</button><button class="outline" id="st-file">'+download+' .txt</button></div>'+
          '<div class="buttons st-chats">'+open('https://chatgpt.com/','ChatGPT')+open('https://claude.ai/new','Claude')+open('https://gemini.google.com/','Gemini')+'</div>'
        $('st-copy').onclick=async()=>{
          try{await navigator.clipboard.writeText(preview.value);notify(say('Prompt copied','Prompt tersalin'))}
          catch{$('st-details').open=true;preview.focus();preview.select();status.textContent=say('Select Copy on your device.','Pilih Salin di perangkatmu.')}
        }
        $('st-file').onclick=()=>save(preview.value,select.value+'.txt')
      }else if(mode==='connect'){
        panel.innerHTML='<h2>'+say('Use VEA in your tools','Hubungkan ke alatmu')+'</h2><p>'+say('Import the ZIP as a custom skill in Claude. Includes all 47 public references and licenses. No executable or private Memory.','Impor ZIP sebagai skill kustom di Claude. Berisi 47 referensi publik dan lisensi. Tanpa program atau Memory pribadi.')+'</p><div class="buttons"><button class="solid" id="st-zip">'+download+' vea-chat.zip</button>'+open('https://claude.ai/plugins','Claude')+'</div><h3>MCP</h3>'+command('https://vea.manef.dev/api/mcp')+'<div class="buttons"><a class="outline" href="#setup">'+say('CLI & compact setup','Pengaturan CLI & compact')+' →</a></div>'
        $('st-zip').onclick=()=>save(Uint8Array.from(atob(archive),ch=>ch.charCodeAt(0)),'vea-chat.zip')
      }else{
        panel.innerHTML=mode==='online'?'<h2>OpenRouter · :free</h2><p>'+say('Sends the exact prompt to OpenRouter and its model provider only when you click Send. Your own key goes directly to OpenRouter and is cleared after use. Free quotas and data policies vary. No paid fallback.','Saat dikirim, prompt diteruskan ke OpenRouter dan penyedia model. Kunci milikmu langsung ke OpenRouter dan dihapus dari kolom setelah dipakai. Kuota gratis dan kebijakan data bervariasi. Tanpa cadangan berbayar.')+'</p><label for="st-model">Model</label><select id="st-model">'+pairs(remote.map(m=>[m,m]),remote[0])+'</select><label for="st-key">OpenRouter key</label><input id="st-key" type="password" maxlength="512" autocomplete="off" spellcheck="false" placeholder="'+say('One request only','Satu permintaan')+'">'+go+'<a class="st-info" target="_blank" rel="noopener noreferrer" href="https://openrouter.ai/docs/guides/routing/model-variants/free">'+say('Limits and availability','Batas dan ketersediaan')+' ↗</a>':
          '<h2>WebLLM · WebGPU</h2><p>'+say('Runs in your browser. The first run downloads the runtime and several hundred MB of model files from public CDNs. Model files may stay cached. Small models work best with short briefs.','Berjalan di browser. Pemakaian pertama mengunduh program dan model ratusan MB dari CDN publik. Berkas model dapat tersimpan di cache. Gunakan brief pendek untuk model kecil.')+'</p><label for="st-model">Model</label><select id="st-model">'+pairs([[local[0],'Qwen 2.5 · 0.5B · ~1.1 GB VRAM'],[local[1],'SmolLM2 · 360M · ~580 MB VRAM']],local[0])+'</select>'+go
        $('st-model').onchange=update
        $('st-run').onclick=run
        $('st-stop').onclick=()=>{reset();status.textContent=say('Stopped.','Dihentikan.')}
      }
      update()
      if(mode==='device'&&!navigator.gpu)status.textContent=say('WebGPU unavailable. Use Copy prompt or a supported browser.','WebGPU tidak tersedia. Salin prompt atau pilih browser yang mendukung.')
    }
    async function run(){
      const prompt=preview.value,model=$('st-model').value
      if(!prompt||$('st-run').disabled)return
      const token=$('st-key')?.value.trim()
      reset()
      const seq=serial
      const progress=s=>{if(seq===serial)showProgress(status,s)}
      function finish(msg,text){
        if(seq!==serial)return
        if(typeof text==='string'&&text.trim()){
          $('st-answer').textContent=text
          result.hidden=false
          if(/\b(json|srt)\b/i.test(brief.value)){
            review.value=text
            review.closest('details').open=true
            inspect()
          }
          msg=say('Completed','Selesai')+' · '+model
        }
        reset()
        status.textContent=msg
      }
      $('st-run').disabled=true
      $('st-run').setAttribute('aria-busy','true')
      $('st-stop').hidden=false
      deadline=setTimeout(()=>finish(say('Timed out. Try a shorter brief.','Waktu habis. Coba brief lebih pendek.')),mode==='online'?90000:600000)
      if(mode==='online'){
        if(!token||!remote.includes(model))return finish(say('Enter your OpenRouter key.','Masukkan kunci OpenRouter.'))
        controller=new AbortController()
        const options={signal:controller.signal,redirect:'error',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'}
        try{
          progress(say('Checking free availability…','Memeriksa akses gratis…'))
          const list=await fetch(endpoint+'models',options)
          if(!list.ok||!allowed(await list.json(),model))return finish(say('Free access could not be verified. No prompt sent.','Akses gratis belum terverifikasi. Prompt tidak dikirim.'))
          if(seq!==serial)return
          progress(say('Waiting for the model…','Menunggu model…'))
          const res=await fetch(endpoint+'chat/completions',{...options,method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({model,messages:[{role:'user',content:prompt}],max_tokens:800,provider:{allow_fallbacks:false,max_price:{prompt:0,completion:0,request:0}}})})
          if(!res.ok)return finish('HTTP '+res.status+' · '+say('Check your key, free quota and model availability.','Periksa kunci, kuota gratis, dan ketersediaan model.'))
          const data=await res.json()
          finish(say('No response text.','Tidak ada jawaban teks.'),data?.choices?.[0]?.message?.content)
        }catch{finish(say('Connection failed. No retry made.','Koneksi gagal. Tidak ada pengiriman ulang.'))}
      }else{
        const fail=say('Check WebGPU, storage, memory and network, or use Copy prompt.','Periksa WebGPU, penyimpanan, memori dan jaringan atau pilih Salin prompt.')
        if(!navigator.gpu||!local.includes(model))return finish(fail)
        if(prompt.length>5500)return finish(say('Shorten the brief for this small model.','Perpendek brief untuk model kecil ini.'))
        try{
          progress(say('Loading WebLLM…','Memuat WebLLM…'))
          const url=URL.createObjectURL(new Blob(['('+workerProgram.toString()+')()'],{type:'text/javascript'}))
          try{worker=new Worker(url,{type:'module'})}finally{URL.revokeObjectURL(url)}
          worker.onerror=()=>finish(fail)
          worker.onmessage=({data})=>{
            if(data.generating)progress(say('Generating locally…','Memproses secara lokal…'))
            else if(Number.isFinite(data.progress))progress('WebLLM · '+data.progress+'%')
            else finish(fail,data.text)
          }
          worker.postMessage({prompt,model})
        }catch{finish(fail)}
      }
    }
    $('st-save').onclick=()=>save($('st-answer').textContent,'vea-output.txt')
    all('[data-st-mode]').forEach(b=>b.onclick=()=>action(b.dataset.stMode))
    brief.oninput=include.onchange=update
    select.onchange=()=>{
      if(brief.value===defaultBrief)brief.value=defaultBrief=example(select.value)
      history.replaceState(null,'','#studio/'+select.value+'/'+language)
      update()
    }
    $('st-example').onclick=()=>{brief.value=defaultBrief=example(select.value);update();brief.focus()}
    action('copy')
  }
  root.VEAStudio={mount,leave:()=>leave(),compose,allowed,checkOutput}
})(window)
