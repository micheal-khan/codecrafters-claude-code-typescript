import OpenAI from "openai";

async function main() {
  const [, , flag, prompt] = process.argv;
  if (flag !== "-p" || !prompt) process.exit(1);

  const apiKey = process.env.OPENROUTER_API_KEY;
  const baseURL =
    process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1";
  if (!apiKey) process.exit(1);

  const client = new OpenAI({ apiKey, baseURL });

  const messages: any[] = [{ role: "user", content: prompt }];

  while (true) {
    const response = await client.chat.completions.create({
      model: "anthropic/claude-haiku-4.5",
      messages,
      tools: [
        {
          type: "function",
          function: {
            name: "Read",
            description: "Read file contents",
            parameters: {
              type: "object",
              properties: {
                file_path: { type: "string" },
              },
              required: ["file_path"],
            },
          },
        },
        {
          type: "function",
          function: {
            name: "Write",
            description: "Write content to file",
            parameters: {
              type: "object",
              properties: {
                file_path: { type: "string" },
                content: { type: "string" },
              },
              required: ["file_path", "content"],
            },
          },
        },
        {
          type: "function",
          function: {
            name: "Bash",
            description: "Execute a bash command",
            parameters: {
              type: "object",
              properties: {
                command: { type: "string" },
              },
              required: ["command"],
            },
          },
        },
      ],
    });

    const message = response.choices[0].message;

    if (message.tool_calls && message.tool_calls.length > 0) {
      messages.push(message);

      for (const toolCall of message.tool_calls) {
        const args = JSON.parse(toolCall.function.arguments);

        if (toolCall.function.name === "Read") {
          const content = await Bun.file(args.file_path).text();
          messages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            content,
          });
        }

        if (toolCall.function.name === "Write") {
          await Bun.write(args.file_path, args.content);
          messages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            content: "File written successfully",
          });
        }

        if (toolCall.function.name === "Bash") {
          const proc = Bun.spawn(["bash", "-c", args.command], {
            cwd: process.cwd(), // IMPORTANT
            stdout: "pipe",
            stderr: "pipe",
          });

          const stdout = await new Response(proc.stdout).text();
          const stderr = await new Response(proc.stderr).text();
          await proc.exited;

          messages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            content: stdout + stderr,
          });
        }
      }

      continue;
    }

    if (message.content) {
      console.log(message.content.trim());
      process.exit(0);
    }
  }
}

main();
