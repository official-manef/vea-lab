/* Checks the structure of an answer in the browser. Nothing is sent. */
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
if (typeof module !== 'undefined') module.exports = checkOutput
