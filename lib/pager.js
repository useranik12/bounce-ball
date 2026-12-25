/** The links to the other pages of a list: got is what its loop loaded, search the query of the address. */
export function pagerHtml(pager, got, search) {
  if (!got || got.failed || !got.page || got.page.n < 1) return "";
  const { n, x, total: counted, more } = got.page;
  const count = got.rows.length;
  const total = Math.max(counted ?? 0, count);
  const page = Math.floor(x / n) + 1;
  const pages = Math.max(1, Math.ceil(total / n));
  const stepsOnly = !(pages > 1 || total > count) && (more || page > 1);
  if (!stepsOnly && pages === 1 && page === 1) return "";
  const href = (to) => {
    const params = new URLSearchParams(search);
    if (to <= 1) params.delete(pager.k);
    else params.set(pager.k, String(to));
    return "?" + params.toString().replace(/&/g, "&amp;");
  };
  const step = ([before, after, off], enabled, to) => (enabled ? before + href(to) + after : off);
  let html = pager.open + step(pager.prev, page > 1, page - 1);
  if (!stepsOnly && pager.num)
    for (const item of range(page, pages))
      html +=
        item === 0
          ? pager.num[1]
          : pager.num[0] + href(item) + '" aria-label="Page ' + item + '"' + (item === page ? ' aria-current="page"' : "") + ">" + item + "</a></li>";
  return html + step(pager.next, stepsOnly ? more : page < pages, page + 1) + "</ul></nav>";
}

/** The page numbers to draw; 0 is a gap. */
function range(current, last) {
  const at = Math.min(Math.max(1, current), last);
  if (last <= 7) return Array.from({ length: last }, (_, i) => i + 1);
  const from = Math.max(at - 1, 2);
  const to = Math.min(at + 1, last - 1);
  const items = [1];
  if (from > 2) items.push(from === 3 ? 2 : 0);
  for (let n = from; n <= to; n++) items.push(n);
  if (to < last - 1) items.push(to === last - 2 ? last - 1 : 0);
  items.push(last);
  return items;
}
