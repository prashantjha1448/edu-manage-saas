# Phase 7 & 8: Docker, CI/CD & AWS Production Architecture

## 1. Production Architecture
```mermaid
flowchart LR
  User["Browser / Mobile"] --> CF["CloudFront + S3 (React)"]
  User --> ALB["AWS ALB (HTTPS)"]
  ALB -->|"/api/v1/health/ready"| ECS["ECS Fargate / EC2 (Node.js Container)"]
  ECS --> PG["PostgreSQL (RDS / Neon)"]
  ECS --> Redis["ElastiCache Redis"]
  ECS --> Mongo["MongoDB Atlas / DocumentDB"]
  User -->|"Direct Signed Upload"| CLD["Cloudinary"]
  RZP["Razorpay"] -->|"Webhook HMAC"| ALB
```

## 2. Local Full-Stack Docker Commands
```bash
# Start Postgres + MongoDB + Redis + Backend
docker compose up --build

# Run SQL migrations inside running backend container
docker compose exec backend node src/config/migrate.js

# Stop containers cleanly
docker compose down
```

## 3. AWS Setup Checklist (`ap-south-1` Mumbai)
1. **ECR Repository:** Create private repo `chh-sms-backend`.
2. **Secrets Manager / SSM Parameter Store:** Store `NEON_DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `RAZORPAY_*`, `MONGODB_URI`, `REDIS_URL`, `CLOUDINARY_*`. Never bake `.env` into Docker images.
3. **ALB Target Group:**
   - Health check path: `/api/v1/health/ready`
   - Healthy HTTP code: `200`
   - Deregistration delay: `15s` (matches Node's `SIGTERM` graceful shutdown).
4. **ECS Fargate / Auto Scaling (Phase 8 Scale):**
   - Minimum 2 tasks across 2 Availability Zones.
   - Target tracking scaling policy on CPU (65%) + ALB RequestCountPerTarget.
5. **GitHub Actions OIDC:**
   - Add GitHub Repo Secret: `AWS_ROLE_ARN`
   - Add GitHub Repo Variables: `AWS_REGION=ap-south-1`, `ECS_CLUSTER`, `ECS_SERVICE`, `AWS_DEPLOY_ENABLED=true`.
