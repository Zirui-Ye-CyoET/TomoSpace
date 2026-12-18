// Each model has a separate undo array, including after session restore.
const futures = new WeakMap();
export function checkpoint(stack, value) {
  futures.delete(stack);
  stack.push(value);
  if (stack.length > 30) stack.shift();
}
export function stepModel(stack, snapshot, redo) {
  let future = futures.get(stack);
  if (!future) {
    future = [];
    futures.set(stack, future);
  }
  const [from, to] = redo ? [future, stack] : [stack, future];
  if (!from.length) return null;
  to.push(snapshot());
  return from.pop();
}
export function appendRevision(h, entry, combine) {
  h.entries.splice(h.pos + (combine ? 0 : 1), Infinity, entry);
  if (h.entries.length > 100) h.entries.shift();
  h.pos = h.entries.length - 1;
}
export function historyDirection(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return 0;
  const key = e.key.toLowerCase();
  return key === "y" || (key === "z" && e.shiftKey) ? 1 : key === "z" ? -1 : 0;
}

// Store only inverse operations, never a volume or an entire scene.
const replay = new WeakMap();
export function rememberRedo(owner, revision, apply) {
  let entries = replay.get(owner);
  if (!entries || entries.revision !== revision) {
    entries = { revision, steps: [] };
    replay.set(owner, entries);
  }
  entries.steps.push(apply);
  if (entries.steps.length > 100) entries.steps.shift();
}
export function replayNext(owner, revision) {
  const entries = replay.get(owner);
  if (entries?.revision !== revision) {
    replay.delete(owner);
    return false;
  }
  const apply = entries.steps.pop();
  if (!apply) return false;
  apply();
  return true;
}
export function toggleRating(review, key, value) {
  const before = review[key];
  const after = before === value ? "" : value;
  checkpoint(ratingStack(review), { key, before, after });
  review[key] = after;
}
const ratings = new WeakMap();
function ratingStack(review) {
  if (!ratings.has(review)) ratings.set(review, []);
  return ratings.get(review);
}
export function stepRating(review, redo) {
  const past = ratingStack(review);
  let future = futures.get(past);
  if (!future) {
    future = [];
    futures.set(past, future);
  }
  const [from, to] = redo ? [future, past] : [past, future];
  const change = from.pop();
  if (!change) return false;
  review[change.key] = redo ? change.after : change.before;
  to.push(change);
  return true;
}
