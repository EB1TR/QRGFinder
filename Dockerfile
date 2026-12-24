FROM python:3.13-slim
WORKDIR /app
RUN pip install --no-cache-dir requests dbfread
COPY changes.py ilg_config.py seasons.py vocabulary.py iso.tab normalize.py server.py update.py sources.py ./
COPY html/ html/
CMD ["python", "-u", "server.py"]
COPY html/config.example.js html/config.js
