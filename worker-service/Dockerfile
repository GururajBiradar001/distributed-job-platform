# syntax=docker/dockerfile:1

# Stage 1: Build the application
FROM maven:3.9-eclipse-temurin-21 AS build

WORKDIR /app

# Copy Maven configuration first
COPY pom.xml ./pom.xml

# Download dependencies using persistent Maven cache
RUN --mount=type=cache,target=/root/.m2/repository \
    mvn dependency:go-offline -B

# Copy application source code
COPY src ./src

# Build application using cached dependencies
RUN --mount=type=cache,target=/root/.m2/repository \
    mvn package -DskipTests -B

# Stage 2: Runtime
FROM eclipse-temurin:21-jre

WORKDIR /app

# Copy the compiled JAR from the build stage
COPY --from=build /app/target/*.jar app.jar

# Worker service port
EXPOSE 8082

# Start the Spring Boot worker service
ENTRYPOINT ["java", "-jar", "app.jar"]