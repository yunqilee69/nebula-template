FROM maven:3.9.11-eclipse-temurin-21 AS builder

WORKDIR /workspace
COPY . .
RUN mvn -f backend/pom.xml -DskipTests --no-transfer-progress package

FROM eclipse-temurin:21-jre-alpine AS runtime

RUN addgroup -S nebula \
    && adduser -S nebula -G nebula \
    && mkdir -p /app/data/storage/temp /app/data/storage/content \
    && chown -R nebula:nebula /app

WORKDIR /app
COPY --from=builder /workspace/backend/target/nebula-template-backend-*.jar /app/nebula.jar

USER nebula
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=60s --retries=3 CMD wget -qO- http://127.0.0.1:8080/actuator/health >/dev/null || exit 1

ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75.0", "-jar", "/app/nebula.jar"]
