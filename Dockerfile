# GradeWise web app: Express API + built React client (+ optional embedded worker).
# One image, two roles:  API  -> npm run start -w server   (default)
#                        worker -> npm run start:worker -w server
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
# mongodb-memory-server (dev only) would download a MongoDB binary; production uses MONGODB_URI.
ENV MONGOMS_DISABLE_POSTINSTALL=1
RUN npm ci
COPY shared shared
COPY server server
COPY client client
RUN npm run build -w client && npm prune --omit=dev

FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=4000
WORKDIR /app
COPY --from=build /app /app
# Runtime scratch space (uploads are staged here before going to storage) must be writable by the app user.
RUN mkdir -p /app/.data && chown -R node:node /app/.data
USER node
EXPOSE 4000
CMD ["npm", "run", "start", "-w", "server"]
