const $ = selector => document.querySelector(selector)
const replies = ['Status?', 'Continue', '/compact', 'PR merged', 'Auth done', 'LGTM, merge', 'Tag Codex']
const profiles = [
  ['Agent Deck','#00d4ff',['Next','Done','This computer','Machine 2','Machine 3','Machine 4','Stop / hold to undo','Send & next / hold to steer / double-tap for background','The pile','New thread / hold for local / double-tap for scratch'],['Effort','Open usage'],['Status?','Yes','/compact','PR merged','Auth done','OK, continue','Tag Codex'],'Tap a glowing key to open the thread behind it. Drag the dial or press the top-right joystick.'],
  ['Cockpit & Git','#b876ff',['Model','Mode','Diff','Worktree','Branch','Settle','Terminal','Preview','Copy PR','Files'],['Recent thread','Settle thread'],['/plan','/grill-me','/boost','/learn','Review diff','Commit & PR','Build & test'],'Pick a model, inspect changes and open a PR without leaving T3 Code.'],
  ['Founder Apps','#ffb320',['T3 Code','Rex','Chrome','WhatsApp','Telegram','Xcode','Slack','Raycast','Cheat sheet','Screenshot'],['Volume','Play / pause'],replies,'Jump between apps. The dial now controls your music.'],
  ['Rex Terminal','#22d88b',['Split →','Split ↓','Copy','Paste','Zoom','Close','Ctrl C','Enter','Clear','New tab'],['Terminal tab','New tab'],['git status','git diff --stat','git push','rex ls','/clear','/compact','/usage'],'Split panes, move through tabs and run Git commands from the joystick.'],
  ['Browser PR','#ff5481',['Back','Forward','URL','Copy','Reopen','DevTools','Close','Reload','Find','New tab'],['Browser tab','Reload'],['LGTM','PR merged','@codex review','Fix comments','Rebase','Check CI','Ship it'],'Navigate Chrome and reach for a review reply on the joystick.']
]
const reasons = [
 ['Stop sits on the outside for a quick escape.','Send and move on with one press beside Stop.','See everything that waits for you on one page.','Start fresh from the opposite end of the row.'],
 ['Choose a model beside the mode switch.','Change how the selected model works.','Start the review row by inspecting changes.','Isolate work beside the diff shortcut.','Switch branches beside worktrees.','Finish a thread at the end of the row. Hold to pin.','Open a shell below the diff.','Check the result next to the terminal.','Copy a PR number. Hold for the ref.','Pick a file. Hold to stash your prompt.'],
 ['Keep your main workspace in the first slot.','Focus a shell right beside T3 Code.','Start the web and chat row in Chrome.','Open WhatsApp beside Telegram.','Switch chat apps with one finger.','Return to the IDE at the row’s edge.','Open team chat just below Chrome.','Launch commands from the center.','Check bindings next to the launcher.','Capture the screen from the outside key.'],
 ['Make a right pane with the first split key.','Create a pane below beside the right split.','Copy from the shell beside Paste.','Paste without moving to the keyboard.','Enlarge a pane before deciding to close it.','Close the pane from the row’s edge.','Interrupt a process in the Stop position.','Run the command in the Send position.','Clear output beside Enter.','Open a tab in the New thread position.'],
 ['Go back with the left navigation key.','Move forward with the right key.','Focus the address bar beside Copy.','Copy a selected link beside URL.','Restore a closed tab near Close.','Inspect the page from the row’s edge.','Close this tab in the Stop position.','Refresh the PR beside Close.','Search the page next to Reload.','Open a tab in the New thread position.']
]
const states = ['Needs you','Working','Finished','Quiet']
const colors = ['#ff3b30','#ffb52b','#3ae595','#e4e5e5']
const opens = ['whoever has waited longest, on any machine','the newest finished work you have not read','what is most urgent on this computer','what is most urgent on your second machine','what is most urgent on your third machine','what is most urgent on your fourth machine']
const statusIds = [0,2,1,0,2,3]
let layer = 0, focus = -1, rotation = 0, lastTap = -1000
const play = $('.play'), radial = $('#radial'), stick = $('#stick'), dial = $('#dial')
function inspect(title, detail) {
  $('#inspect strong').textContent = title
  $('#inspect div').textContent = detail
}
function bind(button, hint, press = hint) {
  button.onpointerenter = e => { if(e.pointerType === 'mouse') hint() }
  button.onfocus = () => { if(button.matches(':focus-visible')) hint() }
  button.onclick = () => {
    button.classList.add('pressed')
    setTimeout(() => button.classList.remove('pressed'),150)
    press()
  }
}
function menu(open) {
  radial.hidden = !open
  stick.setAttribute('aria-expanded', open)
  for(const button of document.querySelectorAll('#device > button, .key')) button.inert = open
  if(open) $('#close').focus({preventScroll:true})
}
// Next and Done stay put; two machines move between working, finished and quiet.
setInterval(() => {
  if (layer || document.hidden || !radial.hidden) return
  for (const i of [4,5]) {
    const button = $('#keys').children[i]
    if (focus === i || button.matches(':hover, :focus')) continue
    const state = statusIds[i] = statusIds[i]%3+1
    button.style.setProperty('--led',colors[state])
    button.classList.toggle('pulse',state===0)
    button.setAttribute('aria-label',profiles[0][2][i]+' · '+states[state])
  }
}, 6500)
function showLayer(index) {
  menu(false)
  layer = index
  const [name,color,keys,encoder,slots,description] = profiles[layer]
  play.style.setProperty('--rgb',color)
  $('#layers').childNodes.forEach((b,i) => b.setAttribute('aria-pressed', i===index))
  $('#legend').innerHTML = layer ? 'L0'+(layer+1)+' &nbsp; / &nbsp; '+name : states.map((s,i) => '<span><i style="background:'+colors[i]+'"></i>'+s+'</span>').join('')
  $('#keys').replaceChildren()
  keys.forEach((key,i) => {
    const b = document.createElement('button')
    const agent = !layer && i<6
    const state = statusIds[i]
    b.className = 'key'+(i<6?' frost':'')+(agent && state===0?' pulse':'')+(agent && i===focus?' focused':'')
    b.style.left = [17.1,33.7,50.3,67][i<2?i+1:(i-2)%4]+'%'
    b.style.top = (i<2?15.6:i<6?31.45:47.45)+'%'
    b.style.setProperty('--led',agent?colors[state]:color)
    if(layer) b.innerHTML = '<span>'+key+'</span>'
    b.setAttribute('aria-label',agent?key+' · '+states[statusIds[i]]:key)
    const hint = () => agent ? inspect(key+' · '+states[statusIds[i]],'Tap to open '+opens[i]+'.') : inspect(key,reasons[layer][layer?i:i-6])
    bind(b,hint,() => {
      if(!agent) return hint()
      focus = i
      $('.focused')?.classList.remove('focused')
      b.classList.add('focused')
      inspect('Opened from '+key,'T3 Code opens '+opens[i]+'. Tap again for the next one.')
    })
    $('#keys').append(b)
  })
  dial.setAttribute('aria-label',encoder.join(' / '))
  radial.querySelectorAll('.slot').forEach(b=>b.remove())
  slots.forEach((slot,i) => {
    const b = document.createElement('button')
    const angle = i*2*Math.PI/7
    b.className = 'slot'
    b.style.left = 50+34*Math.sin(angle)+'%'
    b.style.top = 50-36*Math.cos(angle)+'%'
    b.textContent = slot
    const hint = () => inspect('Joystick '+(i+1)+' / '+slot,['Insert a frequent reply','Prompt a development skill','Insert a frequent reply','Type a shell command','Draft a PR reply'][layer]+' with one flick, keeping the main keys free for navigation.')
    bind(b,hint,()=>{menu(false);stick.focus({preventScroll:true});hint()})
    radial.append(b)
  })
  inspect('L'+(layer+1)+' / '+name,description)
  const message = 'My favorite Agent Deck layer is '+name+'. A live light for every machine on a Work Louder Creator Micro 2. Which shortcuts would you map?\n\nBuilt by @elkriefy\nhttps://github.com/MaTriXy/agent-deck\n\n#AgentDeck #WorkLouder #BuildInPublic'
  $('#tweet').textContent = message
  $('#intent').href = 'https://twitter.com/intent/tweet?text='+encodeURIComponent(message)
}
profiles.forEach(([name,color],i)=>{
  const button = document.createElement('button')
  button.innerHTML = '<i style="background:'+color+'"></i>L'+(i+1)
  button.title = name
  button.setAttribute('aria-label','L'+(i+1)+' '+name)
  button.onclick = ()=>showLayer(i)
  $('#layers').append(button)
})
bind($('#next'),()=>inspect('Next layer','The lower-right corner always cycles layers. Next up is '+profiles[(layer+1)%5][0]+'.'),()=>showLayer((layer+1)%5))
bind($('#mic'),()=>inspect('2u mic · Tap or double-tap','Handy dictation and T3 raw audio share one wide thumb key on every layer.'),()=>{
  const now = performance.now(), twice = now-lastTap < 420
  lastTap = twice ? -1000 : now
  inspect(twice?'T3 raw audio · ⌘⇧D':"Handy dictation · ⌘′",twice?'Double-tap for hands-free audio on any layer.':'Tap once for text on any layer. Try a double-tap for T3 audio.')
})
bind(stick,()=>inspect('Joystick · 7 shortcuts','Press to open quick actions without giving up a key.'),()=>menu(true))
function closeMenu(){menu(false);stick.focus({preventScroll:true});inspect('Joystick','Press to reopen the seven shortcuts.')}
$('#close').onclick = closeMenu
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!radial.hidden) closeMenu()})
document.addEventListener('pointerdown',e=>{if(!radial.hidden&&!radial.contains(e.target)) menu(false)})
function turn(direction) {
  rotation += direction*30
  dial.style.transform = 'rotate('+rotation+'deg)'
  inspect(profiles[layer][3][0]+(direction>0?' +':' −'),'Turn the top-left dial to step in either direction. Press for '+profiles[layer][3][1].toLowerCase()+'.')
}
let start, moved
dial.onpointerdown = e=>{dial.setPointerCapture(e.pointerId);start=e.clientX-e.clientY;moved=false}
dial.onpointermove = e=>{
  if(!dial.hasPointerCapture(e.pointerId)) return
  const pos = e.clientX-e.clientY
  if(Math.abs(pos-start)>8){turn(Math.sign(pos-start));moved=true;start=pos}
}
dial.onwheel = e=>{e.preventDefault();turn(e.deltaY<0?1:-1)}
dial.onkeydown = e=>{
  moved=false
  if(e.key.startsWith('Arrow')){e.preventDefault();turn(['ArrowUp','ArrowRight'].includes(e.key)?1:-1)}
}
bind(dial,()=>inspect(profiles[layer][3][0]+' dial','Drag, scroll or use arrow keys for fine adjustments. Press for '+profiles[layer][3][1].toLowerCase()+'.'),()=>{
  if(!moved) inspect(profiles[layer][3][1],'Press the dial for the companion action without moving your hand.')
})
let timer
async function copy(element) {
  try {await navigator.clipboard.writeText(element.textContent);$('#toast').textContent='Copied!'}
  catch {
    const range=document.createRange()
    range.selectNodeContents(element)
    const selection=window.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    $('#toast').textContent='Text selected — copy manually'
  }
  clearTimeout(timer)
  timer=setTimeout(()=>$('#toast').textContent='',2200)
}
$('#install').onclick=()=>copy($('#install code'))
$('#copyPost').onclick=()=>copy($('#tweet'))
showLayer(0)
