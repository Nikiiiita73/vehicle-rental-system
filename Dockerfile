FROM ruby:3.2-slim

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends build-essential libsqlite3-dev \
  && gem install --no-document sqlite3 webrick \
  && apt-get purge -y --auto-remove build-essential \
  && rm -rf /var/lib/apt/lists/*

COPY . .

ENV BIND_ADDRESS=0.0.0.0
ENV PORT=8123
EXPOSE 8123

CMD ["ruby", "server.rb"]
