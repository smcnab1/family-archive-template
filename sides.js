// Paternal and maternal views of the tree. This only filters what the charts draw, never the saved data.
function familyLinks(people, edges) {
  const kin = Object.fromEntries(Object.keys(people).map(id =>
    [id, { parents: new Set(), children: new Set(), siblings: new Set(), partners: new Set(), others: new Set() }]))
  const join = (from, to, there, back) => { if (kin[from] && kin[to]) { kin[from][there].add(to); kin[to][back].add(from) } }
  for (const id in people) for (const parent of people[id].parents) join(id, parent, 'parents', 'children')
  for (const { type, from, to } of edges) {
    if (type === 'parent') join(from, to, 'parents', 'children')
    else if (type === 'sibling') join(from, to, 'siblings', 'siblings')
    else if (type === 'partner') join(from, to, 'partners', 'partners')
    else join(from, to, 'others', 'others')
  }
  return kin
}
// Everyone reachable from the starting people, entering only those that are allowed.
function reach(start, next, allowed = () => true) {
  const found = new Set(start)
  for (const id of found) for (const other of next(id)) if (allowed(other)) found.add(other)
  return found
}
// A side is its parent's blood relatives plus anyone linked to them, stopping at the other parent's
// ancestors and blood relatives. Tentative links count. Surnames never do.
function sidePeople(people, side, edges) {
  const slot = { paternal: 0, maternal: 1 }[side], root = Object.keys(people)[0]
  if (slot === undefined || !root) return people
  const kin = familyLinks(people, edges)
  const parent = people[root].parents[slot], otherParent = people[root].parents[1 - slot]
  const line = id => reach([id].filter(Boolean), id => kin[id].parents)
  const ownLine = line(parent), otherLine = line(otherParent)
  // Siblings belong to both sides, unless their recorded parents show they are half-siblings.
  const isSibling = id => {
    const known = new Set([...kin[root].parents, ...kin[id].parents])
    return known.size <= 2 && known.size < kin[root].parents.size + kin[id].parents.size
  }
  const household = [root, ...kin[root].siblings, ...Object.keys(people).filter(isSibling)]
  // Up to ancestors and their siblings, then only down, so a child never leads to its other parent.
  const blood = (own, theirs) => {
    const allowed = id => own.has(id) || !theirs.has(id)
    const elders = reach(own, id => [...kin[id].parents, ...kin[id].siblings], allowed)
    return reach([...elders, ...household], id => [...kin[id].children, ...kin[id].siblings], allowed)
  }
  const ours = blood(ownLine, otherLine), theirs = blood(otherLine, ownLine)
  const allowed = id => !theirs.has(id) && !otherLine.has(id)
  // The other parent's child from another relationship must not bring in that partner's family.
  const linked = id => Object.entries(kin[id]).flatMap(([type, ids]) =>
    type === 'parents' && ids.has(otherParent) ? [] : [...ids])
  const shown = reach(ours, linked, allowed)
  // Someone from the other side who married in is shown, but their family is not.
  for (const id of ours) {
    const spouses = [...kin[id].partners, ...[...kin[id].children].flatMap(child => [...kin[child].parents])]
    for (const spouse of spouses) if (!otherLine.has(spouse)) shown.add(spouse)
  }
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
  const shown = sidePeople(people, side, edges)
  if (!shown[chosen]) chosen = Object.keys(people)[0] || ''
  if (trace?.some(id => !shown[id])) trace = null
  showSide()
}
// Someone outside the current side can still be opened from People, Search or Trace.
function reveal(ids) {
  const shown = sidePeople(people, side, edges)
  if (ids.some(id => !shown[id])) setSide('both')
}
