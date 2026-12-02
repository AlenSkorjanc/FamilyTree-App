# Family Tree

A full-stack family-tree editor built around a graph data model. People are independent nodes; parent/child and partnership records are edges. This supports up to two biological/adoptive parents per child, remarriage, adoption, half-siblings, pedigree collapse, and arbitrarily deep ancestry without recursive persistence objects.

## Requirements

- Java 21
- Node.js 20.19+ (Node 22 or 24 recommended)
- Docker with Docker Compose

PostgreSQL does not need to be installed on the host. No global Gradle installation is needed because the backend includes the Gradle Wrapper.

## Run locally

Start PostgreSQL from the repository root:

```bash
docker compose up -d
```

Start the backend in a second terminal:

```bash
cd backend
./gradlew bootRun
```

Start the frontend in a third terminal:

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. Vite proxies `/api`, `/oauth2`, and `/login/oauth2` to the backend at `http://localhost:8080`; same-origin requests through the Vite proxy also work when the app is opened from a mobile device over the local network. Direct cross-origin API access must still be explicitly permitted with `ALLOWED_ORIGINS`.

Local database defaults are `localhost:5432`, database `family_tree`, and user/password `family_tree`. Override them with `DB_URL`, `DB_USERNAME`, and `DB_PASSWORD`. Uploaded profile images are stored in `backend/data/photos` by default; set `PHOTO_STORAGE_PATH` to use another persistent location. Compose variables are documented in `.env.example`; production deployments should supply secrets externally.

Stop the database with `docker compose down`. Add `-v` only if you intentionally want to remove the persisted local database volume.

### Email delivery over HTTP

Account verification, password reset, and password-change emails use an HTTP API. `AccountMailService` composes the messages; `EmailApiSender` maps them to the selected provider. Local delivery uses [Mailpit's send API](https://mailpit.axllent.org/docs/usage/sending-messages/):

```dotenv
MAIL_ENABLED=true
MAIL_PROVIDER=mailpit
MAILPIT_API_URL=http://localhost:8025/api/v1/send
MAIL_FROM=noreply@familytree.local
MAIL_API_TIMEOUT=5s
```

Start Mailpit with `docker compose up -d mailpit` and open <http://localhost:8025>. If you change `MAILPIT_WEB_PORT`, update `MAILPIT_API_URL` to match. For an app container on the Compose network, use `http://mailpit:8025/api/v1/send`. The app uses Mailpit's HTTP port; the optional SMTP port exposed by Compose is independent of application delivery.

A Brevo adapter is included for later activation using the [transactional email API](https://developers.brevo.com/reference/send-transac-email):

```dotenv
MAIL_ENABLED=true
MAIL_PROVIDER=brevo
BREVO_API_KEY=your-api-key
MAIL_FROM=verified-sender@your-domain.example
FRONTEND_URL=https://your-app.example
```

Create an API key in Brevo and verify the sender/domain before enabling live delivery. The adapter sends plain text and escaped HTML to `https://api.brevo.com/v3/smtp/email`, with the key only in the `api-key` header. Brevo delivery is tested against its API contract with mocked responses; live delivery requires your credentials. No Brevo key is needed for Mailpit or when `MAIL_ENABLED=false`.

Supply these settings as backend environment variables. A `.env` file is a convenient source for `docker run --env-file .env` or your IDE's environment loader; the backend does not import it automatically. Docker Compose reads `.env` for its own services. Restart the backend after changing its environment, or recreate a container created with `--env-file`.

The API client has a configurable five-second connection/read timeout, does not follow redirects, and does not automatically retry rejected requests. Delivery failures return `503 EMAIL_DELIVERY_FAILED` without exposing provider responses, message bodies, or credentials. `MAIL_ENABLED=false` skips account emails entirely, so users cannot complete email verification through delivered messages. SMTP host/credential settings no longer configure the application's email delivery.

## Tests and builds

Backend integration tests use a disposable PostgreSQL container:

```bash
cd backend
./gradlew test
./gradlew build
```

Frontend tests and production build:

```bash
cd frontend
npm test
npm run build
```

## Architecture

- `backend/`: Kotlin, Spring Boot, Spring Web MVC, Bean Validation, Spring Data JPA, Flyway, and PostgreSQL.
- `frontend/`: React, strict TypeScript, Vite, React Flow, ELK.js, TanStack Query, and React Hook Form.
- `docker-compose.yml`: persistent local PostgreSQL service.

The backend follows controller → service → repository layers. Controllers exchange immutable DTOs and never expose JPA entities. Transactional services enforce tree membership, self-link, duplicate, date, and ancestry-cycle rules. Centralized exception handling returns structured errors. Flyway owns the database schema; Hibernate only validates it.

The frontend obtains a flat graph in one request, lays it out with ELK, and displays it as fixed React Flow nodes and edges. Each tree has a stable `/trees/{uuid}` URL that can be bookmarked or opened directly, while renaming a tree leaves its URL unchanged. All partners are grouped and aligned horizontally, and the layout is recalculated whenever graph data changes. Selecting a person exposes quick actions directly on their tree card for adding a parent, partner, or child; the relationship is preselected and relevant surname data is suggested. Person forms use a controlled gender selection, native whole-field date pickers, and validated profile-image upload. Search results center and select a node, and the interface supports English and Slovenian. The details panel derives relatives from edge records and supports editing, linking existing people, creating relatives, and removing links.

### Database model

- `family_trees`: independent tree roots and metadata.
- `app_user`: local application accounts; password hashes are Argon2id and may be absent for social-only accounts.
- `user_identity`: Google/Facebook identities stored separately from application users.
- `refresh_token`: hashes of rotating opaque refresh tokens and their session families.
- `family_tree_user_access`: per-account tree grants with view or edit permission.
- `family_tree_public_links`: independently managed public links, each with view or edit permission and an enabled flag.
- `people`: one canonical row per person. Only `first_name` is required.
- `family_tree_people`: tree memberships for each person. A parent branch can show the same person, partners, and children in another tree without duplicating their profiles.
- `parent_child_relationships`: directed edges; new links support **biological** or **adoptive** types and each child can have **at most two parents total**. Legacy step/other rows are kept readable for safe reconciliation but cannot be created or changed into unsupported types.
- `partnerships`: logical undirected edges stored in canonical UUID order. `is_current` is symmetric and explicit; each person may participate in at most one current partnership, while existing migrated relationships safely remain non-current.

Removing a person from a tree removes their membership and relationships in that tree. The canonical profile and any relationships in other trees remain until its last membership is removed. Relationship endpoints must both belong to the same tree. Indexed flat graph data supports arbitrarily deep ancestry without recursive ORM objects or artificial generation limits.

Tree owners can add a parent in a separate tree or move an existing parent branch into a new tree. A selected person card links to other accessible trees that contain their parents. Sharing remains independent for each tree, and editing a profile that appears in multiple trees requires ownership of all of those trees.

## API overview

| Method | Route | Purpose |
| --- | --- | --- |
| `POST`, `GET` | `/api/trees` | Create or list trees |
| `GET`, `PATCH`, `DELETE` | `/api/trees/{treeId}` | Read, rename, or delete a tree |
| `POST`, `GET` | `/api/trees/{treeId}/people` | Create/list people; `?search=name` searches |
| `GET`, `PATCH`, `DELETE` | `/api/trees/{treeId}/people/{personId}` | Person operations |
| `POST` | `/api/trees/{treeId}/people/selection/remove` | Remove selected people from this tree |
| `POST` | `/api/trees/{treeId}/people/selection/new-tree` | Create a tree from selected people; optionally remove them from the source |
| `POST` | `/api/trees/{treeId}/people/{personId}/parent-tree` | Create a separate tree for a parent or move the existing parent branch |
| `POST`, `GET` | `/api/trees/{treeId}/parent-child-relationships` | Create/list edges; `?personId=` scopes results |
| `PATCH`, `DELETE` | `/api/trees/{treeId}/parent-child-relationships/{id}` | Change a parent-child relationship type or remove the edge |
| `POST`, `GET` | `/api/trees/{treeId}/partnerships` | Create/list partnerships; `?personId=` scopes results |
| `PATCH`, `DELETE` | `/api/trees/{treeId}/partnerships/{id}` | Edit/remove a partnership |
| `PATCH` | `/api/trees/{treeId}/people/{personId}/current-partner` | Select or clear the person's symmetric current partnership |
| `GET` | `/api/trees/{treeId}/graph` | Fetch people and all edges in one flat response |
| `GET`, `PUT` | `/api/trees/{treeId}/sharing` | Read or replace sharing settings; account owner only |
| `POST` | `/api/trees/{treeId}/sharing/public-links` | Create an enabled view-only public link; account owner only |
| `GET` | `/api/public/trees/{publicShareId}/graph` | Fetch a graph using an enabled public link and its permissions |

Partnerships are explicit and never inferred from shared children. Selecting a current partner transactionally clears conflicting current partnerships for both people; sending a null partner clears the selection without removing historical relationships. Parent-child links are rejected if they cross trees, duplicate an existing edge, self-link, introduce an ancestry cycle, exceed two parents for a child, or use a new relationship type other than biological/adoptive. The per-tree ancestry lock makes the limit safe across concurrent requests; shared-child copying is transactional, so a rejected child does not partially create a partnership or additional parent links.

## Authentication, guest trees, and sharing

An account is optional when creating a tree. Guest trees and their complete graph data are stored in PostgreSQL just like account-owned trees; the browser stores only their UUIDs in `localStorage`. An opaque, year-long `HttpOnly`, `SameSite=Lax` guest cookie proves that the same browser may read and change them, so a UUID copied from local storage is not sufficient authorization. After registration or sign-in, the application offers to connect selected guest trees from that browser to the profile. Claiming is explicit and atomically replaces guest ownership with account ownership.

An account owner can grant selected existing accounts **view** or **edit** access and create multiple unguessable public URLs at `/shared/{uuid}`. Account grants and public links work independently and can be used together. Each public link has its own view/edit permission and enabled state. New links are immediately saved as enabled, view-only links; permission changes, enabling/disabling, deletions, and account-grant changes take effect when sharing settings are saved. Disabling a link blocks access while preserving its URL for later re-enabling; deleting it revokes that URL.

Visibility is derived from the saved settings: `PUBLIC` when any public link is enabled, `RESTRICTED` when no link is enabled but account grants exist, and `PRIVATE` otherwise. To make a tree private, remove account grants and disable or delete every public link. Guest owners must sign in and claim their tree before configuring sharing.

Viewers can browse the graph. Editors, including visitors using an edit-enabled public link without an account, can create, edit, and remove people and relationships. Renaming or deleting a tree, configuring sharing, and creating a tree from a selection require ownership. Editing a canonical profile shared across multiple trees additionally requires ownership of every linked tree. Public graph responses omit links to other parent trees, and public-link identifiers are exposed only through owner-only sharing settings.

The shared page sends its link ID as `X-Public-Share-Id` when accessing the regular `/api/trees/{treeId}/...` endpoints. The backend checks that the link is enabled, belongs to that tree, and permits the requested operation. `PUT /api/trees/{treeId}/sharing` replaces the account grants and, when supplied, the `publicLinks` list; each link entry contains `id` (omit for a new link), `permission` (`VIEW` or `EDIT`), and `enabled`. Send the previously fetched `publicLinks` as `publicLinkSnapshot` to detect conflicting link changes; a stale snapshot returns `SHARING_LINKS_CHANGED` and requires reloading the settings.

Create an account at `/register` or sign in at `/login`; successful password and social logins use the same local user/session model. The authenticated-user menu shows the current account and provides sign out.

The access token is an application-signed JWT with a default lifetime of 10 minutes. The frontend keeps it only in memory and sends it as a Bearer token. The refresh token is a random opaque value with a default lifetime of 30 days. It is stored only in an `HttpOnly`, `SameSite=Lax` cookie while PostgreSQL stores its SHA-256 hash. Every refresh rotates it; reuse of an old token revokes the complete token family. Browser reload restores the application session through `POST /api/auth/refresh` without localStorage or sessionStorage tokens.

Public authentication endpoints are `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, and `GET /api/auth/providers`. `GET /api/auth/me`, guest-tree claim endpoints, and sharing configuration require a Bearer token. Tree endpoints also accept the guest cookie where guest ownership is supported. Cookie-authenticated state-changing requests use `SameSite=Lax` and credentialed explicit-origin CORS. API writes reject unlisted origins and browser requests with `Sec-Fetch-Site: cross-site` and no origin. OAuth state validation remains managed by Spring Security.

For Google login, create OAuth/OIDC client credentials and set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Register this exact local callback URL:

```text
http://localhost:8080/login/oauth2/code/google
```

For Facebook login, create a Meta application and set `FACEBOOK_CLIENT_ID` and `FACEBOOK_CLIENT_SECRET`. Register this exact local callback URL:

```text
http://localhost:8080/login/oauth2/code/facebook
```

Social buttons remain hidden unless both values for that provider are present. Social success sets only the refresh cookie and redirects to `/auth/callback`; no access or refresh token is placed in a URL. If a provider returns an email already belonging to another account, automatic linking is refused and the user must first authenticate the existing account. Registration verification, forgotten-password recovery, and verified password changes use expiring single-use email tokens whose hashes are stored in PostgreSQL. Infrastructure-backed login rate limiting remains future production-hardening work.

Authentication settings and placeholder values are listed in `.env.example`. Local development generates a signing key on startup when `JWT_SECRET` is empty. Production requires a unique signing secret of at least 32 bytes and an HTTPS frontend URL, and uses secure cookies.

Store production signing keys, database credentials, email API keys, and OAuth client secrets in Koyeb Secrets and inject them into the backend environment at runtime. Vite embeds `VITE_*` settings in the browser bundle, so use that prefix only for public values. The pull-request workflow scans commits for secrets without publishing a report containing the matched values.

## Deployment — Koyeb + Neon

Production uses one container: a Node build stage compiles the React application, a Java 21 build stage copies `frontend/dist` into Spring Boot's static resources and creates the executable JAR, and a small Java 21 JRE stage runs only that JAR. Spring serves both the UI and API on the same host. The application listens on `${PORT:8080}`, uses container-aware heap sizing, runs Flyway on startup, and exposes only `GET /actuator/health` for platform health checks.

The production profile uses a small configurable Hikari pool and `ddl-auto=validate`. Neon must be supplied as a PostgreSQL JDBC URL with TLS, for example `jdbc:postgresql://HOST/DATABASE?sslmode=require`. React API and OAuth requests remain relative and same-origin; Spring's forwarded-header support ensures OAuth callback URLs use the public HTTPS scheme behind Koyeb.

### 1. Create the Neon database

1. Create a Neon project and choose a region near the application, preferably AWS Europe (Frankfurt) when available.
2. Open the project's **Connection Details** and select a pooled connection if Neon offers one for the branch.
3. Copy the host, database, username, and password. Convert the connection string to JDBC form: `jdbc:postgresql://<HOST>/<DATABASE>?sslmode=require`.
4. Keep the password in Koyeb Secrets; do not add it to this repository or a committed `.env` file.
5. No schema import is needed. Flyway applies every migration automatically on first application startup.

### 2. Create the Koyeb service

1. Push the reviewed repository to GitHub, then in Koyeb choose **Create Web Service** and select that GitHub repository.
2. Choose **Dockerfile** as the builder, with repository root as the build context and `Dockerfile` as the Dockerfile path.
3. Select the **Free** instance and the **Frankfurt** region.
4. Configure the service port as `8080` (Koyeb also supplies `PORT` at runtime).
5. Configure an HTTP health check with path `/actuator/health` and expect status `200`.
6. Add the environment variables below. Store values marked secret in Koyeb Secrets.
7. Deploy, wait for Flyway and Spring startup to complete, then verify `/`, `/login`, a direct `/trees/<UUID>` route, and `/actuator/health` on the assigned domain.

Required production configuration:

| Variable | Production value |
| --- | --- |
| `SPRING_PROFILES_ACTIVE` | `prod` |
| `SPRING_DATASOURCE_URL` | Neon JDBC URL ending in `sslmode=require` |
| `SPRING_DATASOURCE_USERNAME` | Neon role/user; secret |
| `SPRING_DATASOURCE_PASSWORD` | Neon password; secret |
| `JWT_SECRET` | unique random secret of at least 32 bytes; secret |
| `JWT_ISSUER` | `family-tree-api` or a stable custom issuer |
| `JWT_AUDIENCE` | `family-tree-web` or a stable custom audience |
| `JWT_ACCESS_TOKEN_TTL` | `10m` |
| `REFRESH_TOKEN_TTL` | `30d` |
| `FRONTEND_URL` | `https://<KOYEB_DOMAIN>` |
| `ALLOWED_ORIGINS` | `https://<KOYEB_DOMAIN>` |
| `MAIL_ENABLED` | `true` when the email API is configured |
| `MAIL_PROVIDER` | `brevo` for live delivery; defaults to `mailpit` locally |
| `BREVO_API_KEY` | Brevo API key; secret, required for enabled Brevo delivery |
| `MAIL_FROM` | verified sender address |

Optional values are `DB_MAX_POOL_SIZE` (default `5`), `DB_MIN_IDLE` (default `1`), `MAIL_API_TIMEOUT` (default `5s`), Google/Facebook credentials, and email token TTL overrides. Do not set `VITE_API_URL`; production always calls the same origin.

### 3. Configure social callbacks

OAuth providers are independent and remain disabled when their credentials are absent. To enable one, add its client ID and client secret to Koyeb and register its production callback:

```text
GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET
https://<KOYEB_DOMAIN>/login/oauth2/code/google
```

```text
FACEBOOK_CLIENT_ID
FACEBOOK_CLIENT_SECRET
https://<KOYEB_DOMAIN>/login/oauth2/code/facebook
```

Keep `FRONTEND_URL=https://<KOYEB_DOMAIN>` so successful OAuth login returns to `/auth/callback` on the same host. Never place access or refresh tokens in redirect URLs.

### Production limitations

The production profile disables local photo uploads and downloads. Externally hosted HTTPS photo URLs still render. Local development photos are accessible to anyone with the file URL. Production uploads need persistent private object storage with authorization tied to tree access.

Live transactional email requires the Brevo API key and a verified sender configured through the variables above. Add rate limits at the platform or gateway for login, registration, password reset, and verification resend. An edit-enabled public link is a credential. Revoke and recreate links issued before the change that restricted their visibility to owners.

### Build and inspect the production image locally

```bash
docker build -t family-tree .
docker compose up -d postgres
local_jwt_secret=$(openssl rand -hex 32)
docker run --rm --network familytree_default -p 127.0.0.1:8080:8080 \
  -e SPRING_PROFILES_ACTIVE=prod \
  -e SPRING_DATASOURCE_URL='jdbc:postgresql://postgres:5432/family_tree' \
  -e SPRING_DATASOURCE_USERNAME=family_tree \
  -e SPRING_DATASOURCE_PASSWORD=family_tree \
  -e JWT_SECRET="$local_jwt_secret" \
  -e FRONTEND_URL='https://localhost:8080' \
  -e ALLOWED_ORIGINS='http://localhost:8080' \
  -e MAIL_ENABLED=false \
  family-tree
```
