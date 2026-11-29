# The app is static files: the model runs in the visitor's browser, so the
# server only has to hand out HTML, JavaScript, the WebAssembly runtime and the
# model files.

# --- Stage 1: build the page and fetch the models ---------------------------
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Downloads the two EfficientDet-Lite models from Google's model storage.
RUN npm run models
RUN npm run build

# --- Stage 2: serve it -------------------------------------------------------
FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
EXPOSE 8000
