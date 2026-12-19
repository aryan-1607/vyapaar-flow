// F15: Escape SQL LIKE/ILIKE wildcards (%, _, \) so user input matches literally.
function escapeLike(str) {
  return String(str || '').replace(/[\\%_]/g, '\\$&');
}

function likePattern(str) {
  return `%${escapeLike(str)}%`;
}

module.exports = { escapeLike, likePattern };
