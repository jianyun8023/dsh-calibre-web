export const API_PREFIX = '/plugins/dsh-calibre-web/api';
// Cover widths the client may ask for; heights keep the 2:3 cover shape. A
// short list bounds how many resized copies Calibre keeps per cover.
export const THUMB_WIDTHS = [160, 320, 480, 640];

export const APPLY_ACTION = 'calibre.apply-fixes';
export const UPDATE_ACTION = 'calibre.update-metadata';
export const DECISIONS_ACTION = 'calibre.book-decisions';
export const FIELD_LABELS = { title: '书名', authors: '作者', isbn: 'ISBN', publisher: '出版社', pubdate: '出版日期', tags: '标签',
  series: '丛书', seriesIndex: '丛书序号', languages: '语言', comments: '简介' };
