FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY server.py registry.json app.html ./
USER 65534:65534
ENV UI_MCP_BIND=0.0.0.0
EXPOSE 8000
CMD ["python", "server.py"]
