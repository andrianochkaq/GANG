# Production web image: builds the React app, then serves it with Nginx.
# Build from the repository root:
#   docker build -f nginx/Dockerfile -t freecook-web .
FROM node:20-alpine AS build

WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci || npm install
COPY frontend/ .

# Empty API URL: the app calls the same origin, Nginx proxies /api/.
ENV VITE_API_URL="" \
    VITE_AUTH_MOCK="false"
RUN npm run build

FROM nginx:1.27-alpine

RUN apk add --no-cache openssl

COPY nginx/nginx.conf /etc/nginx/templates/default.conf.template
COPY nginx/40-certificates.sh /docker-entrypoint.d/40-certificates.sh
RUN chmod +x /docker-entrypoint.d/40-certificates.sh
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80 443
