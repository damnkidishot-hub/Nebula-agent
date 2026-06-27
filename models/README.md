# Models folder

Drop one `.json` descriptor per model here. The **file name** is the model's display name.
For `local` models, also place the `.gguf` weight file in this folder and set `Model` to its file name.

## Descriptor format

```json
{
  "Model type": "openrouter | local",
  "Api": "<api key, or none if local>",
  "Agent-support": "yes | no",
  "Api-base-url": "<openrouter base url, or none if local>",
  "Model": "<gguf file name if local, or provider model id if openrouter>"
}
```

See `Example-GPT-4o.json` and `Example-Local-Llama.json`.
