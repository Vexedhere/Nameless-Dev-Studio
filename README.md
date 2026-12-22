# Nameless Dev Studio

A first working web workspace for sequential AI development: OpenAI generates backend files and Gemini generates a matching frontend. Review all generated code before running it.

## Run locally

Requires Node.js 20 or newer. No dependencies to install.

Set environment variables in your terminal before starting (do not commit keys):

- OPENAI_API_KEY
- GEMINI_API_KEY
- Optional: OPENAI_MODEL (default gpt-4.1-mini), GEMINI_MODEL (default gemini-2.5-flash), PORT (default 3000).

On PowerShell:
```powershell
$env:OPENAI_API_KEY="your-key"
$env:GEMINI_API_KEY="your-key"
npm start
```

Open http://localhost:3000. API calls may incur provider charges. Keys stay on the server. Use only on a trusted local machine; this initial version has no user login or production access controls. Do not expose it publicly.

## Current scope

- Project brief, two sequential provider calls, file viewer and JSON export.
- No automatic GitHub commits, live streaming, code execution, or deployment.
- Provider models must be available to your API accounts. Generated output may need fixes.
