# Docker (Short Guide)

## How Docker works (short version)

Docker packages an application and its dependencies into containers.

- An image is the blueprint.
- A container is a running instance of that image.
- Docker Compose runs multiple containers together with one command.
- Volumes persist data outside container lifetime.

## How we use Docker in this project

This project uses a minimal setup with 2 services in `docker-compose.yml`:

1. `mongo` (MongoDB)
2. `api` (NestJS backend)

The API container connects to MongoDB using:

- `MONGO_URI=mongodb://mongo:27017/telehealth`

`mongo` is the service name, so Docker networking resolves it automatically.

## Why this is minimal and pragmatic

- No Kubernetes
- No Redis
- No queues/brokers
- No extra sidecar containers

Only what is needed to run local review quickly.

## Data persistence (important)

MongoDB uses a named volume: `mongo_data`.

That means:

- `docker compose down` and `docker compose up` keep data
- `docker compose down -v` removes containers and volume (data reset)

## Run

1. Copy `.env.example` to `.env` (optional if defaults are fine)
2. Run: `docker compose up --build`
3. API: `http://localhost:3000`
4. MongoDB: `mongodb://localhost:27017`
