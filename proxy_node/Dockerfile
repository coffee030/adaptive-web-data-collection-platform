FROM python:3.12-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1

RUN pip install --no-cache-dir httpx

COPY proxy_server.py .

EXPOSE 8888
CMD ["python", "proxy_server.py"]
