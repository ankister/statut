FROM node:22-alpine
ENV NODE_ENV=production TZ=Europe/Paris DATA_DIR=/data PORT=3000
WORKDIR /app
COPY package.json server.js page.js themes.js ./
COPY icons ./icons
COPY public ./public
RUN chmod -R a+rX /app
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=60s --timeout=5s --start-period=10s CMD wget -qO- "http://127.0.0.1:$PORT/sante" || exit 1
CMD ["node", "server.js"]
