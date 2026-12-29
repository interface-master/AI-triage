FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY tsconfig.json ./
COPY db ./db
COPY src ./src
USER node
CMD ["npm", "run", "-s", "simulate"]
