const openai = require('./openai');
const anthropic = require('./anthropic');
const heuristic = require('./heuristic');

// OpenRouter, Groq, Gemini's OpenAI-compatible endpoint, DeepSeek, Together, Cerebras,
// Mistral and Ollama all speak the OpenAI Chat Completions protocol (tools + SSE).
const OPENAI_COMPATIBLE_PROVIDERS = [
  'openrouter', 'groq', 'gemini', 'deepseek', 'together', 'cerebras', 'mistral', 'ollama',
];

const PROVIDERS = {
  openai,
  anthropic,
  heuristic,
  ...Object.fromEntries(OPENAI_COMPATIBLE_PROVIDERS.map((p) => [p, openai])),
};

function getProvider(providerName) {
  return PROVIDERS[String(providerName || '').trim().toLowerCase()] || null;
}

module.exports = { getProvider, PROVIDERS, OPENAI_COMPATIBLE_PROVIDERS };
