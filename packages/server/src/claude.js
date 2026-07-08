// Thin wrapper over the Anthropic SDK. This is the only place that talks to the
// Claude API; every client (web, desktop, mobile) reaches it through the server.
import Anthropic from '@anthropic-ai/sdk';
import { config } from './config.js';
import { loadPersona } from './persona.js';
import { knowledgeSystemBlock } from './knowledge.js';

let client = null;
function getClient() {
  if (!config.apiKey) {
    throw new Error('ANTHROPIC_API_KEY is not set. Run the install wizard.');
  }
  if (!client) {
    client = new Anthropic({ apiKey: config.apiKey });
  }
  return client;
}

// Streams the assistant's reply. `onText` is called with each text delta.
// `messages` is the running conversation: [{ role: 'user'|'assistant', content }].
// Returns the full assembled reply text.
export async function streamChat({ messages, onText, signal }) {
  const anthropic = getClient();
  // Persona (the "voice") + any drop-in reference material for this call.
  const system = loadPersona() + knowledgeSystemBlock();

  let full = '';
  const stream = anthropic.messages.stream(
    {
      model: config.model,
      max_tokens: 4096,
      system,
      // Adaptive thinking: let the model decide how much to reason per turn.
      thinking: { type: 'adaptive' },
      messages,
    },
    { signal },
  );

  stream.on('text', (delta) => {
    full += delta;
    if (onText) onText(delta);
  });

  await stream.finalMessage();
  return full;
}
