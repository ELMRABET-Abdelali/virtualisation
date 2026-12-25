function guideLink(){
  const id=location.hash.slice(1)
  document.querySelector('#guide').href='index.html#'+(id==='fichiers'?'github':id||'intro')
}
addEventListener('hashchange',guideLink)
guideLink()