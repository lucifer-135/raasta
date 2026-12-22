import react from "@vitejs/plugin-react"
import { loadEnv, type Plugin } from "vite"
import { defineConfig } from "vitest/config"

/** Runs the Vercel function inside the dev server, with the key from the .env file in the project folder. */
function localFunction(): Plugin {
  return {
    name: "local-extract-function",
    apply: "serve",
    configureServer(server) {
      // Setting an environment variable to undefined would store the text "undefined" as the key.
      process.env.ADAPTION_API_KEY ??= loadEnv(server.config.mode, "..", "ADAPTION_").ADAPTION_API_KEY ?? ""
      server.middlewares.use("/api/extract", async (incoming, outgoing) => {
        const chunks: Buffer[] = []
        for await (const chunk of incoming) chunks.push(chunk)
        const { POST } = await server.ssrLoadModule("/api/extract.ts")
        const request = new Request("http://localhost/api/extract", {
          method: "POST",
          headers: { "content-type": incoming.headers["content-type"] ?? "" },
          body: Buffer.concat(chunks),
        })
        const response: Response = await POST(request)
        outgoing.writeHead(response.status, { "content-type": "application/json" }).end(await response.text())
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), localFunction()],
  test: { include: ["src/**/*.test.ts"] },
})
