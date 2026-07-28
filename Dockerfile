# Imagem única de desenvolvimento, usada pelos serviços `api` e `worker`.
# O comando de cada serviço é definido no docker-compose.yml.
FROM node:22-alpine

WORKDIR /app

# Instala dependências primeiro para aproveitar o cache de camadas do Docker.
COPY package*.json ./
RUN npm install

# Copia o código. Em desenvolvimento este conteúdo é sobreposto pelo bind mount
# do docker-compose (./src -> /app/src), habilitando hot reload via `tsx watch`.
COPY . .

EXPOSE 3000

# Comando padrão (sobrescrito por serviço no compose).
CMD ["npm", "run", "dev:api"]
