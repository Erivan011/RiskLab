FROM eclipse-temurin:17-jdk AS build
WORKDIR /app
COPY src ./src
RUN mkdir out && javac -d out src/risklab/*.java \
    && java -cp out risklab.ExposureTest \
    && java -cp out risklab.ForwardIllustrationTest \
    && java -cp out risklab.ServerTest
FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=build /app/out ./out
USER 10001
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["java", "-cp", "out", "risklab.Server", "--healthcheck"]
CMD ["java", "-cp", "out", "risklab.Server"]
