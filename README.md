# view-counter

Contador de visualizações demonstrando **eventual consistency** com o padrão
*write-behind* (write-back): o caminho quente escreve num contador em memória
(Redis) e um processo separado persiste no banco (Postgres) de forma assíncrona.

## Arquitetura

```
             POST /pages/:id/view
   cliente ───────────────────────►  ┌─────────┐   HINCRBY    ┌─────────┐
                                      │   api   │ ───────────► │  Redis  │
   cliente ◄───────────────────────  └─────────┘              │ (hash   │
             GET  /pages/:id/views                             │ pending)│
                     │                                         └────┬────┘
                     │ persisted + pending                          │ RENAME + drena
                     ▼                                               ▼
                ┌─────────┐   UPSERT (views += delta)          ┌─────────┐
                │Postgres │ ◄───────────────────────────────── │ worker  │
                └─────────┘                                     └─────────┘
```

- **`api`** (app 1 — incrementa): cada view é um `HINCRBY` atômico no Redis.
  Responde `202 Accepted` sem tocar no banco. Leitura de total = valor
  persistido no Postgres **+** delta pendente no Redis (quase tempo real).
- **`worker`** (app 2 — persiste): a cada `FLUSH_INTERVAL_MS`, move o hash de
  pendências com `RENAME` (atômico) e aplica os deltas no Postgres com um
  `INSERT ... ON CONFLICT DO UPDATE SET views = views + delta`.

### Por que `RENAME`?

`RENAME` é atômico: os increments que chegam **durante** a persistência caem num
hash novo e não são perdidos nem contados em dobro. Se o worker cair no meio de
um flush, a chave temporária é reprocessada na inicialização (`recover`).

## Como rodar

```bash
cp .env.example .env      # já existe um .env com defaults de dev
docker compose up --build
```

Sobe 4 containers: `postgres`, `redis`, `api` (porta 3000) e `worker`.
Hot reload via `tsx watch` — editar `src/` recarrega o serviço.

## Endpoints

```bash
# Registrar uma visualização
curl -X POST http://localhost:3000/pages/home/view

# Consultar o total (persisted + pending)
curl http://localhost:3000/pages/home/views

# Healthcheck
curl http://localhost:3000/health
```

### Demo de eventual consistency

```bash
# Dispara 10 views rápidas
for i in $(seq 1 10); do curl -s -X POST http://localhost:3000/pages/home/view >/dev/null; done

# Logo em seguida: pending=10, persisted=0 (ainda não foi pro banco)
curl http://localhost:3000/pages/home/views

# Espere o intervalo de flush (default 5s) e consulte de novo:
# pending=0, persisted=10 — o banco convergiu.
sleep 6 && curl http://localhost:3000/pages/home/views
```

Inspecionar o banco diretamente:

```bash
docker compose exec postgres psql -U viewcounter -d viewcounter -c "SELECT * FROM page_views;"
```

## Estrutura

```
src/
  shared/            # código compartilhado pelas duas apps
    config.ts        # configuração via env
    data-source.ts   # DataSource do TypeORM
    redis.ts         # cliente ioredis
    entities/
      PageView.ts    # entidade / tabela page_views
  api/server.ts      # app 1: incrementa (Redis)
  worker/index.ts    # app 2: persiste (Redis -> Postgres)
```

## Comandos úteis

```bash
docker compose up --build      # sobe tudo
docker compose logs -f worker  # acompanha os flushes
docker compose down            # para (mantém os dados nos volumes)
docker compose down -v         # para e apaga os volumes (reset total)
```

## Notas para produção (fora do escopo deste dev env)

- Trocar `synchronize: true` do TypeORM por **migrations**.
- Escalar o `worker` requer um lock distribuído (só uma instância deve drenar).
- Trocar `KEYS` por `SCAN` na recuperação.
- Definir uma política de persistência do Redis (AOF já está ligado aqui).
```
