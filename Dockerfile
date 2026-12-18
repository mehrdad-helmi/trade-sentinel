FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN npm install -g pnpm@10.28.2
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json index.html ./
COPY src ./src
COPY test ./test
COPY web ./web
RUN pnpm test && pnpm build && CI=true pnpm prune --prod

FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY src ./src
COPY package.json .
RUN mkdir data && chown node:node data
USER node
ENV HOST=0.0.0.0
ARG REVISION=local
ENV REVISION=$REVISION
LABEL org.opencontainers.image.revision=$REVISION
EXPOSE 3000
CMD ["node","src/server.ts"]
