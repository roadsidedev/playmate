# Railway Deployment Checklist - 1000 Concurrent Players

## 📋 Pre-Deployment Checklist

### 1. Railway Plan
- [ ] Upgraded to a paid plan with sufficient resources
- [ ] Memory allocation: **2GB minimum** (4GB recommended)
- [ ] CPU allocation: **2 vCPUs minimum**

### 2. Environment Variables

#### Critical Variables (Backend Service)

```bash
# Node.js Configuration
NODE_OPTIONS=--max-old-space-size=2048 --expose-gc

# AI Configuration
AI_MOVE_CONCURRENCY=10
AI_MOVE_QUEUE_TIMEOUT=30000

# Database
DATABASE_URL=postgresql://user:password@host:port/database

# Server
PORT=3001
NODE_ENV=production

# CORS (comma-separated)
CORS_ORIGIN=https://your-frontend.vercel.app

# Blockchain
RPC_URL=https://sepolia.base.org
CONTRACT_ADDRESS=your-deployed-contract-address
CHAIN_ID=84532

# Wallet Keys
ADMIN_PRIVATE_KEY=...
SIGNER_PRIVATE_KEY=...
RELAYER_PRIVATE_KEY=...

# Farcaster
FARCASTER_PRIVATE_KEY=...
```

#### Frontend Variables (Vercel)

```bash
NEXT_PUBLIC_APP_URL=https://your-frontend.vercel.app
NEXT_PUBLIC_SOCKET_URL=https://your-backend.railway.app
NEXT_PUBLIC_API_URL=https://your-backend.railway.app
NEXT_PUBLIC_CHECKERS_ESCROW_ADDRESS=your-contract-address
NEXT_PUBLIC_USDC_ADDRESS=0x036CbD53842c5426634e7929541eC2318f3dCF7e
NEXT_PUBLIC_CHAIN_ID=84532
NEXT_PUBLIC_RPC_URL=https://sepolia.base.org
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=...
NEXT_PUBLIC_FARCASTER_FID=...
```

### 3. Database Setup

- [ ] Neon/Railway Postgres database provisioned
- [ ] Database connection limit ≥ 50 (Railway backend uses 20 connections)
- [ ] Migrations run successfully
- [ ] Connection pooling configured (automatic via Railway)

### 4. Smart Contract Deployment

- [ ] CheckersEscrowV4 contract deployed to Base Sepolia
- [ ] Contract verified on BaseScan
- [ ] USDC token configured (0x036CbD53842c5426634e7929541eC2318f3dCF7e)
- [ ] Admin, Signer, Relayer wallets funded with ETH for gas
- [ ] Contract initialized via backend startup (automatic)

## 🚀 Deployment Steps

### Step 1: Deploy Backend to Railway

```bash
# 1. Connect Railway to your GitHub repo
railway login
railway link

# 2. Create backend service
railway service create backend

# 3. Set environment variables (use Railway dashboard or CLI)
railway variables set NODE_OPTIONS="--max-old-space-size=2048 --expose-gc"
railway variables set AI_MOVE_CONCURRENCY=10
# ... set all other variables from checklist above

# 4. Deploy
railway up
```

### Step 2: Deploy Frontend to Vercel

```bash
# 1. Connect Vercel to your GitHub repo
vercel login
vercel link

# 2. Set environment variables in Vercel dashboard
# (See frontend variables list above)

# 3. Deploy
vercel --prod
```

### Step 3: Configure CORS

Update backend environment variable:
```bash
CORS_ORIGIN=https://your-frontend.vercel.app,https://your-preview.vercel.app
```

### Step 4: Test Deployment

```bash
# Test backend health
curl https://your-backend.railway.app/health

# Expected response:
# {"status":"ok","timestamp":"2024-12-01T..."}

# Check environment configuration in logs
railway logs

# Look for startup log:
# 🔧 Environment Configuration: {
#   "aiConcurrency": "10 (default - optimized for 1000 users)",
#   "dbMaxConnections": 20,
#   "gcEnabled": "Yes (AI memory optimization)"
# }
```

## 📊 Post-Deployment Monitoring

### Key Metrics to Watch

#### Railway Dashboard
1. **Memory Usage**
   - Normal: 400-800MB
   - Under load: 1200-1500MB
   - **Alert if**: >1800MB (consider upgrading to 4GB plan)

2. **CPU Usage**
   - Normal: 10-30%
   - Under load: 50-70%
   - **Alert if**: >90% sustained

3. **Network**
   - Typical: 1-10 MB/min
   - Under load: 50-200 MB/min

#### Application Logs

Watch for these logs:
```bash
# Good logs
✅ Database connection successful
🚀 Server running on port 3001
🎯 Production optimizations enabled
💾 Initial memory: ~100MB / ~150MB

# Warning logs
⚠️ AI queue size: 20+ games (moderate load)
⚠️ Database health check failed, attempting reconnection

# Error logs (investigate immediately)
❌ Database connection failed
❌ Uncaught Exception detected
❌ AI move queue timeout for game
```

### Load Testing

Run after deployment to verify capacity:

```bash
# Install k6
brew install k6  # macOS
# or download from https://k6.io/

# Create test file (load-test.js)
cat > load-test.js << 'EOF'
import { check } from 'k6';
import http from 'k6/http';
import ws from 'k6/ws';

export let options = {
  stages: [
    { duration: '2m', target: 100 },  // Ramp to 100 users
    { duration: '3m', target: 500 },  // Ramp to 500 users
    { duration: '5m', target: 1000 }, // Ramp to 1000 users
    { duration: '5m', target: 1000 }, // Stay at 1000 users
    { duration: '2m', target: 0 },    // Ramp down
  ],
};

export default function () {
  // Test HTTP endpoint
  let res = http.get('https://your-backend.railway.app/health');
  check(res, { 'status is 200': (r) => r.status === 200 });
  
  // Test WebSocket connection
  const url = 'wss://your-backend.railway.app';
  ws.connect(url, function (socket) {
    socket.on('open', function open() {
      console.log('WebSocket connected');
    });
    socket.on('close', function close() {
      console.log('WebSocket disconnected');
    });
    socket.on('error', function error(e) {
      console.log('WebSocket error:', e.error());
    });
  });
}
EOF

# Run load test
k6 run load-test.js
```

Expected results:
- **HTTP**: 95%+ success rate, <200ms response time
- **WebSocket**: 95%+ connection success, <100ms latency
- **AI Moves**: <5 second average response time

## 🔧 Tuning Guidelines

### If Memory Usage is High (>1800MB)

1. **Reduce AI concurrency**:
   ```bash
   railway variables set AI_MOVE_CONCURRENCY=7
   ```

2. **Check for memory leaks**:
   ```bash
   # Enable memory profiling
   railway variables set NODE_OPTIONS="--max-old-space-size=2048 --expose-gc --inspect"
   
   # Connect Chrome DevTools to investigate
   # Railway > Service > Metrics > Memory Profiling
   ```

### If AI Response is Slow (>5 seconds)

1. **Increase AI concurrency** (if memory allows):
   ```bash
   railway variables set AI_MOVE_CONCURRENCY=12
   ```

2. **Upgrade Railway plan** for more CPU:
   - 2 vCPUs → 4 vCPUs

### If Database Connections Exhausted

1. **Check connection pool** in logs:
   ```
   Error: remaining connection slots are reserved
   ```

2. **Increase database connection limit** in Neon/Railway Postgres settings:
   - Railway Postgres: Automatically scales
   - Neon: Upgrade to higher tier or enable connection pooling

3. **Reduce backend connection pool** (if database limit can't be increased):
   - Edit `apps/backend/src/db/index.ts`
   - Change `max: 20` to `max: 15`

## 🆘 Emergency Rollback

If experiencing critical issues:

### Quick Rollback (Railway)

```bash
# Revert to previous deployment
railway rollback

# Or use Railway dashboard:
# Service > Deployments > Click "..." on previous deployment > Redeploy
```

### Conservative Configuration

If issues persist, use these conservative settings:

```bash
# Reduce resource usage
railway variables set AI_MOVE_CONCURRENCY=5
railway variables set NODE_OPTIONS="--max-old-space-size=1536 --expose-gc"
```

And manually revert AI depth to 3:
1. Go to Railway dashboard
2. Open service editor
3. Edit `apps/backend/src/services/AIService.ts`:
   - Line 136: `MAX_DEPTH = 3`
   - Line 654: `depth = 3`
4. Redeploy

## ✅ Success Criteria

Your deployment is successful when:

- [ ] Health check responds with 200 OK
- [ ] Frontend loads without errors
- [ ] Can create and join games
- [ ] AI responds within 3 seconds on average
- [ ] Memory usage stable at <1500MB under load
- [ ] No database connection errors in logs
- [ ] WebSocket connections stable (no frequent disconnects)
- [ ] 1000 concurrent users tested successfully

## 📞 Support

If you encounter issues:

1. **Check Railway logs**: `railway logs --follow`
2. **Check browser console**: F12 > Console
3. **Review optimization docs**: [PRODUCTION_OPTIMIZATION.md](./PRODUCTION_OPTIMIZATION.md)
4. **Database metrics**: Check Neon/Railway Postgres dashboard
5. **Sentry/monitoring**: Set up error tracking for production

---

**Last Updated**: December 2024  
**Target Capacity**: 1000 concurrent players  
**Recommended Plan**: Railway Pro ($20/month) + Neon Pro ($19/month)
