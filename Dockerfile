FROM node:20-alpine
WORKDIR /app
COPY package.json server.js index.html view.html styles.css app.js view.js ./
RUN mkdir -p /app/data
VOLUME ["/app/data"]
ENV PORT=3000 HOST=0.0.0.0 DATA_DIR=/app/data
EXPOSE 3000
CMD ["node", "server.js"]
