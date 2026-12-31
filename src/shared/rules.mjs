export const RULES = [
  ['spamEmail', 'delete', '作者/出版社含邮箱'],
  ['spamPromo', 'delete', '垃圾推广信息'],
  ['spamName', 'delete', '垃圾作者/出版社名'],
  ['badPublisher', 'delete', '低质出版源'],
  ['japanese', 'delete', '日系内容'],
  ['adult', 'delete', '色情/成人内容'],
  ['nonChinese', 'delete', '非中文书籍'],
  ['tagSpam', 'fix', '标签含推广水印'],
  ['urlPublisher', 'fix', '出版社为网址'],
  ['sourceSiteTag', 'fix', '标签含来源站水印'],
  ['titleCleanup', 'fix', '标题含无用描述（建议清理）'],
  ['metadataGap', 'review', '元数据缺失'],
  ['invalidISBN', 'review', 'ISBN 无效'],
  ['invalidYear', 'review', '出版年份异常'],
  ['duplicate', 'review', '疑似重复'],
  // Plugin extensions, built on CalibreMate's SeriesVolumeParser and BoxsetKeywords.
  ['seriesFromTitle', 'fix', '书名含卷次但未设丛书'],
  ['boxsetTitle', 'review', '疑似套装书'],
  ['periodical', 'review', '期刊/杂志'],
].map(([id, level, label]) => ({ id, level, label }));

export const BOXSET_TAG = 'cm_boxset';

export const VERDICT_LABELS = { delete: '待删除', fix: '待修正', review: '待复核', ok: '合格' };

export const DIMENSIONS = [
  ['identity', '书名与作者', 20], ['isbn', 'ISBN', 15], ['cover', '封面', 10],
  ['description', '简介', 15], ['tags', '标签', 10], ['publication', '出版信息', 10],
  ['duplicate', '重复风险', 10], ['language', '语言', 5], ['formats', '书籍格式', 5],
].map(([id, label, maximum]) => ({ id, label, maximum }));
