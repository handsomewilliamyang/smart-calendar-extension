FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY server.js ./
ENV HOST=0.0.0.0
ENV PORT=3847
EXPOSE 3847
CMD ["node", "server.js"]
