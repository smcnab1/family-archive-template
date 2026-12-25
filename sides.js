// Paternal and maternal views of the tree. This only filters what the charts draw, never the saved data.
function sidePeople(people, side) {
  const slot = { paternal: 0, maternal: 1 }[side], root = Object.keys(people)[0]
  if (slot === undefined || !root) return people
  const shown = new Set([root, people[root].parents[slot]].filter(Boolean))
  for (const id of shown) if (id !== root) for (const parent of people[id].parents) if (parent) shown.add(parent)
  return Object.fromEntries(Object.entries(people).filter(([id]) => shown.has(id)))
}
function sideNames(config, side) {
  const names = config.sides?.[side]
  return { title: names?.title ?? config.siteTitle, familyName: names?.surname ?? config.familyName }
}
function sideFromUrl(config, search) {
  const side = new URLSearchParams(search).get('side')
  return Object.hasOwn(config.sides ?? {}, side) ? side : 'both'
}
function sideUrl(href, side) {
  const url = new URL(href)
  if (side !== 'both') url.searchParams.set('side', side)
  else if (url.searchParams.has('side')) url.searchParams.delete('side')
  return url.href
}
function showSide() {
  history.replaceState(null, '', sideUrl(location.href, side))
  const { title, familyName } = sideNames(siteConfig, side)
  document.title = title
  $('familyName').textContent = familyName
  $('brand').ariaLabel = familyName + ' family tree'
}
function setSide(next) {
  side = next
  const shown = sidePeople(people, side)
  if (!shown[chosen]) chosen = Object.keys(people)[0] || ''
  if (trace?.some(id => !shown[id])) trace = null
  showSide()
}
// Someone outside the current side can still be opened from People, Search or Trace.
function reveal(ids) {
  const shown = sidePeople(people, side)
  if (ids.some(id => !shown[id])) setSide('both')
}
