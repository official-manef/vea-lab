'use strict';
const $=id=>document.getElementById(id);
const {db,names,strings,sources,common,refs,legal}=JSON.parse($('veadata').textContent);
const fields=['src','ctx','req'].map($), modes=[...document.querySelectorAll('[data-mode]')], draft=new Map();
const skill=$('skill'),host=$('host'),fmt=$('format'),box=$('prompt'),note=$('notice'),panel=$('inside'),dlg=$('dialog');
const examples={
'vea-data-funnel':['D1 · 120 masuk, 72 mulai checkout, 36 selesai. D2 · Tidak ada peserta pada kelompok B.','Per orang, satu minggu lengkap, urutan masuk lalu checkout lalu selesai. Nyatakan rasio dari 0 sampai 1.','Hitung checkout_to_finish, overall dan group_b. Gunakan null bila penyebut nol.'],
'code-review':['D1 · search.js menampilkan semua respons begitu diterima. D2 · Hanya hasil pencarian terakhir yang boleh ditampilkan.','Permintaan “cat” dimulai dahulu. Permintaan “car” dimulai belakangan dan selesai lebih dulu.','Jelaskan satu urutan kegagalan dan satu uji regresi dalam bahasa Indonesia.'],
'vea-video-analyze':['T1 · 00:04–00:07 “Select Export.” Hanya transkrip yang tersedia.','Pisahkan pengamatan visual dan ucapan menurut rentang waktu.','Apa yang bisa dikonfirmasi tentang kamera dan ucapan pada rentang itu?'],
'vea-design-ui':['R1 · Tabel berisi nama model, kondisi pengujian, nilai dan jumlah sampel.','Pembaca ingin membandingkan dua model di layar 390 px atau 1440 px. Nama model terpanjang berisi 42 karakter.','Susun hierarki tabel dan perilaku saat skor seri serta saat filter tidak menemukan hasil. Jelaskan cara menguji navigasi papan ketik.'],
'vea-video-generate':['R1 · Foto produk berupa cangkir kopi putih dengan label biru, disetujui untuk konsep.','Satu adegan 5 detik tanpa suara. Label dan bentuk cangkir harus tetap sama.','Buat prompt untuk gerakan kamera mendekat perlahan saat uap naik. Hanya teks untuk ditinjau. Jangan jalankan render.']
};
const wanted=()=>{const key=location.hash.slice(1).split('/')[0];return Object.hasOwn(db,key)?key:''};
let id=wanted()||'vea-data-funnel',mode='all',text='';
for (const [v,k] of Object.entries(db).sort((a,b)=>a[1].title.localeCompare(b[1].title,'id'))) skill.add(new Option(k.title+'  ·  '+v.replace(/^vea-/,''),v));
for (const [k,v] of Object.entries(names)) host.add(new Option(v,k));
skill.value=id;host.value='claude';
const usual=()=>({'vea-data-funnel':'json','vea-code-frontend':'html','vea-video-caption':'srt'}[id]||'');
fmt.value=usual();
function values(){return fields.map(t=>t.value)}
function setFields(arr){fields.forEach((n,i)=>n.value=arr[i]||'')}
function node(parent,tag,txt){const n=document.createElement(tag);n.textContent=txt;parent.append(n);return n}
function escapeTag(s){return s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')}
function render(scroll=true){
 const sourceEl=$('skill-references');
 if(sourceEl.dataset.skill!==id){sourceEl.innerHTML=window.VEASourceRefs.render(id,true);sourceEl.dataset.skill=id}

 const provider=host.value, [parts,i]=db[id].templates[provider][fmt.value], instructions=parts.map(p=>strings[p]).join('\n\n');
 let j=0;
 const input=strings[i].replace(/\[([^\]]+)\]/g, (all,placeholder)=>{
    const hints=[
      ({cohere:'ID dokumen dan bagian yang mendukung jawaban',copilot:'File, fungsi, dan tes yang relevan',gemini:'Sumber beserta halaman atau penanda waktu',azure:'Kebijakan resmi, cakupan, dan masa berlaku'})[provider]||'Materi yang boleh dipakai beserta ID sumber',
      db[id].context,
      ({openai:'Tujuan, audiens, dan kriteria keberhasilan',copilot:'Perubahan, batasan, dan kasus regresi',mistral:'Tujuan, label, dan contoh',bedrock:'Pola hasil dan aturan untuk data kosong',qwen:'Tujuan, izin alat, dan kapan harus berhenti',grok:'Tujuan, skema, dan makna nilai',deepseek:fmt.value==='json'?'Tujuan, batasan, dan contoh struktur JSON':''})[provider]||'Tujuan, batasan, dan audiens'
    ];
    const field=fields[j];field.placeholder=hints[j++];
    return field.value.trim()?provider==='claude'?escapeTag(field.value):field.value:all;
 });
 const obj={skill_id:id,provider:provider||'portable',instructions,input};
 text=({all:instructions+'\n\n'+input,system:instructions,input,json:JSON.stringify(obj,null,2)})[mode];
 const pos=box.scrollTop;box.replaceChildren();
 if(mode==='json')box.textContent=text;
 else for(const s of text.split(/(^#{1,3} [^\n]+|^\*\*Check the result\.\*\*|^\d+\. |\[[^\]\n]+\])/gm)){
    if(s.startsWith('#')||s.startsWith('**')||/^\d+\. $/.test(s))node(box,'b',s);
    else if(s.startsWith('['))node(box,'em',s);else box.append(document.createTextNode(s));
 }
 $('filename').textContent=id.replace(/^vea-/,'')+(mode==='json'?'.json':'.txt');
 $('count').textContent=Array.from(text).length.toLocaleString('id')+' karakter';
 $('sample').hidden=values().some(v=>v.trim());
 $('explain').textContent=names[provider]+' · Lihat panduan dan sumber';
 $('copy').querySelector('span').textContent=({all:'Salin prompt',input:'Salin input',system:'Salin instruksi',json:'Salin JSON'})[mode];
 note.textContent='';box.scrollTop=scroll?0:pos;
}
function choose(next){
 mode=next;
 modes.forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.mode===mode)));render()
}
modes.forEach(b=>b.onclick=()=>choose(b.dataset.mode));
skill.onchange=()=>{
 draft.set(id,{values:values(),format:fmt.value});id=skill.value;
 const saved=draft.get(id);setFields(saved?.values||[]);
 fmt.value=saved?.format??usual();choose('all')
};
host.onchange=fmt.onchange=()=>render();
fields.forEach(f=>f.oninput=()=>{if(mode==='system')choose('input');else render(false);if(mode==='all')box.scrollTop=box.scrollHeight});
$('sample').onclick=()=>{setFields(examples[id]||['','',db[id].brief]);choose('all');box.scrollTop=box.scrollHeight;note.textContent='Contoh fiktif siap disunting.';$('src').focus()};
$('clear').onclick=()=>{setFields([]);choose('all');$('src').focus()};
$('view').onclick=()=>{box.focus({preventScroll:true});$('right').scrollIntoView({block:'start'})};
$('copy').onclick=async()=>{
 const active=text;
 try{await navigator.clipboard.writeText(active);if(active===text)note.textContent='Disalin.'}
 catch{box.focus();const s=getSelection();s.removeAllRanges();const r=document.createRange();r.selectNodeContents(box);s.addRange(r);note.textContent='Teks dipilih. Tekan Ctrl+C atau ⌘C.'}
};
$('download').onclick=()=>{
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:mode==='json'?'application/json':'text/plain'}));
 a.href=url;a.download='vea-'+(host.value||'universal')+'-'+mode+'-'+$('filename').textContent;
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)
};
function info(kind){
 panel.replaceChildren();$('modalhead').textContent=kind==='legal'?'Lisensi dan atribusi':kind==='all'?'Sumber resmi':db[id].title;
 if(kind==='legal'){
   for(const [title,body] of Object.entries(legal)){const d=node(panel,'details','');node(d,'summary',title);node(d,'pre',body)}
 }else{
   if(kind!=='all'){
     node(panel,'p',names[host.value]+' · '+id);
     node(panel,'p','Gunakan kolom Instruksi untuk aturan tetap dan Input untuk bahan tugas. JSON di pratinjau berisi kedua bagian. Format hasil di formulir mengatur jawaban yang diminta.');
     node(panel,'h3','Rujukan skill dan platform')
   }
   node(panel,'p','Ditinjau 19 Desember 2026. Tautan membuka dokumentasi daring. Saran disesuaikan untuk VEA, tanpa menguji keluaran model.');
   const keys=kind==='all'?Object.keys(sources):new Set([...db[id].refs,...(refs[host.value]||[]),...common]);
   for(const k of keys){
     const ref=sources[k],row=node(panel,'article',''),a=node(row,'a',ref.source+'');
     a.href=ref.url;a.target='_blank';a.rel='noreferrer noopener';node(row,'p',ref.practice);
     if(ref.sample!=='response body')node(row,'small','Ditinjau dari cuplikan terindeks.')
   }
 }
 dlg.showModal();dlg.scrollTop=0;$('close').focus()
}
$('close').onclick=()=>dlg.close();$('licence').onclick=()=>info('legal');$('sources').onclick=()=>info('all');$('explain').onclick=()=>info('current');
render();
addEventListener('hashchange',()=>{const key=wanted();if(key&&key!==id){skill.value=key;skill.onchange()}});
$('answer').oninput=$('answer-format').onchange=()=>{$('verdict').textContent=''};
$('check').onclick=()=>{
 const kind=$('answer-format').value;
 $('verdict').textContent=checkOutput(kind,$('answer').value)?'Format benar. Isinya belum diperiksa.':
   kind==='json'?'Belum valid. Pakai JSON saja tanpa teks tambahan.':'Belum valid. Periksa nomor urut, teks, format waktu, baris kosong dan waktu yang tumpang tindih.'
};
