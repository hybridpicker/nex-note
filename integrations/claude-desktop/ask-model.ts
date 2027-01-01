/**
 * Lets a model work with the tools over chat/completions, the one interface that Ollama, DeepSeek, Kimi, Gemini, LM Studio
 * and most other services share. For those who have a model but no client that speaks MCP.
 */

const MOST_STEPS = 40;
const ANSWER_TIMEOUT_MS = 300_000;

interface ToolCall { id: string; type: 'function'; function: { name: string; arguments: string } }
type Message = { role: string; content: unknown; tool_calls?: ToolCall[]; tool_call_id?: string; [other: string]: unknown };

export interface AskModel {
  url: string;
  model: string;
  wish: string;
  key?: string;
  /** The model can read pictures. */
  look?: boolean;
  tools: Array<{ type: 'function'; function: { name: string; description: string; parameters: unknown } }>;
  instructions: string;
  call: (name: string, input: unknown) => Promise<unknown>;
  onStep?: (step: string) => void;
  send?: typeof fetch;
}

const LAST_WORDS = `
You work without a dialogue: nobody can answer a question before you are done. Where the wish leaves something open, take the plainest reading and say so at the end. Do the work with the tools; do not describe what you would do. At the end say in two or three sentences, in the language of the wish, what is different now.`;

export async function askModel({ url, model, wish, key, look = false, tools, instructions, call, onStep, send = fetch }: AskModel) {
  const address = new URL(`${url.replace(/\/+$/, '')}/chat/completions`);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(address.hostname);
  if (address.protocol !== 'https:' && !(local && address.protocol === 'http:')) throw new Error('The address of the model must begin with https://, or with http:// on this computer.');
  const offered = look ? tools : tools.filter((tool) => tool.function.name !== 'see_page');
  const messages: Message[] = [{ role: 'system', content: instructions + LAST_WORDS }, { role: 'user', content: wish }];

  for (let step = 0; step < MOST_STEPS; step += 1) {
    const response = await send(address, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({ model, messages, tools: offered }),
      redirect: 'error',
      signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS),
    });
    if (!response.ok) {
      const said = (await response.text()).slice(0, 300);
      throw new Error(`${address.host} answered ${response.status}${response.status === 401 ? '. Is NEX_NOTE_MODEL_KEY set?' : ''}: ${key ? said.replaceAll(key, '…') : said}`);
    }
    const message = ((await response.json()) as { choices?: Array<{ message?: Message }> }).choices?.[0]?.message;
    if (!message) throw new Error(`${address.host} sent no answer of a model.`);
    // Back as it came: some services want their own fields of the turn again, such as the reasoning.
    messages.push(message);
    if (!message.tool_calls?.length) return typeof message.content === 'string' ? message.content.trim() : '';

    const pictures: unknown[] = [];
    for (const wanted of message.tool_calls) {
      let content: string;
      try {
        let input: unknown;
        try { input = JSON.parse(wanted.function.arguments || '{}'); } catch { throw new Error('The arguments are no JSON.'); }
        onStep?.(`> ${wanted.function.name} ${JSON.stringify(input).slice(0, 400)}`);
        const result = await call(wanted.function.name, input);
        const { image, ...rest } = (result && typeof result === 'object' ? result : {}) as { image?: { data: string; mimeType: string } };
        if (image) pictures.push({ type: 'image_url', image_url: { url: `data:${image.mimeType};base64,${image.data}` } });
        content = typeof result === 'string' ? result : JSON.stringify(image ? { ...rest, picture: 'follows' } : result);
      } catch (error) {
        content = `Error: ${error instanceof Error ? error.message : String(error)}`;
        onStep?.(`  ${content.slice(0, 600)}`);
      }
      messages.push({ role: 'tool', tool_call_id: wanted.id, content });
    }
    if (pictures.length) messages.push({ role: 'user', content: [{ type: 'text', text: 'The page you asked for:' }, ...pictures] });
  }
  throw new Error(`The model was not done after ${MOST_STEPS} steps. What it has changed is in the score; Undo takes it back.`);
}
