# Музыкальные Котятки

Band setlist manager with a song catalog, rehearsal planning and a live stage view. The frontend is a SvelteKit SPA. The API runs on AWS Lambda and DynamoDB.

## Local development

Use Node.js 26. Install dependencies in both packages for the local API and the full test suite.

```sh
npm ci
npm ci --prefix api
```

Create a local `.env` file.

```dotenv
PUBLIC_API_URL=https://bw1e6cey18.execute-api.eu-central-1.amazonaws.com/prod
PUBLIC_TELEGRAM_BOT_USERNAME=kittens_control_center_bot
VITE_DEV_MOCK=1
```

Run `npm run dev`. With `VITE_DEV_MOCK=1`, Vite starts the real API handlers on `http://localhost:8787` with a local DynamoDB emulator and signs you in as a local admin. It seeds from `api/dev/mock-data.json` if present and otherwise uses sample data. Local changes persist in the ignored `api/.dev-data` directory. Stop the dev server before running `npm run mock:reset` to clear local changes. Telegram delivery and S3 receipts require the deployed backend.

Set `VITE_DEV_MOCK=0` to use the API at `PUBLIC_API_URL`. The Telegram widget is configured for `kittens.band`. To test the deployed API from localhost, use your own `auth_token` from the production site's local storage and place it in localhost's local storage. Sessions last 180 days. Writes in this mode affect the configured backend.

## Verification and releases

Run `npm run check`, `npm run build` and the suites in [TESTING.md](TESTING.md). Use `npm run preview` to serve the frontend build locally.

GitHub Actions handles all deployments. Pushes to `main` trigger the [frontend](.github/workflows/deploy-frontend.yml) or [backend](.github/workflows/deploy-backend.yml) workflow when their path filters match. Maintainers can also run the workflows from the Actions tab. The owner can run one-off data migrations locally when needed. The [people migration script](api/scripts/migrate-people.mjs) provides separate validation and parity checks.

See [AGENTS.md](AGENTS.md) for project conventions, [architecture](docs-migration.md) for implementation details, and [notification behavior](api/NOTIFICATIONS.md) for Telegram.
