FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN npm install -g pnpm@10.28.2
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json index.html ./
COPY src ./src
COPY test ./test
COPY web ./web
COPY houston ./houston
RUN pnpm build && CI=true pnpm prune --prod

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY package.json .
RUN mkdir data && chown node:node data
USER node
ENV HOST=0.0.0.0
ARG REVISION=local
ENV REVISION=$REVISION
LABEL org.opencontainers.image.revision=$REVISION
FROM runtime AS houston
COPY --from=build /app/dist-houston ./dist-houston
COPY src/database.ts ./src/database.ts
COPY src/houston ./src/houston
EXPOSE 3280 3281
CMD ["node","src/houston/server.ts"]

FROM runtime AS sentinel
COPY --from=build /app/dist ./dist
COPY src ./src
EXPOSE 3000
CMD ["node","src/server.ts"]
