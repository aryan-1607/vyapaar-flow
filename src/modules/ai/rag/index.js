// Hybrid RAG module (Phase 4): embeddings, indexer, retriever and shared text utils.
const { HELP_ARTICLES } = require('./helpArticles');
const embeddings = require('./embeddings');
const indexer = require('./indexer');
const retriever = require('./retriever');
const text = require('./text');

module.exports = {
  HELP_ARTICLES,
  embeddings,
  indexer,
  retrieve: retriever.retrieve,
  retriever,
  text,
};
