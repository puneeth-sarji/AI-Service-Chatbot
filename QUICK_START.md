# 🚀 Quick Start Guide - AI Service Chatbot

## Get Your Professional Chatbot Running in 3 Minutes!

---

## ⚡ Step 1: Install Dependencies
Open terminal/command prompt in the project folder and run:

```bash
npm install
```

⏱️ **This takes about 1-2 minutes**

---

## ⚡ Step 2: Start the Server
Run:

```bash
npm start
```

You should see:
```
✅ Server is running on http://localhost:3000
🔗 MongoDB connected successfully
📌 Available endpoints:
- http://localhost:3000 (Customer Chat)
- http://localhost:3000/agent (Agent Dashboard)
- http://localhost:3000/analytics (Analytics)
```

---

## ⚡ Step 3: Open the Application
Open your browser and go to:

**http://localhost:3000**

---

## 🎯 Test All Features in 5 Minutes

### 🗣️ For Customer Interface:

1. **Click on the page** - you'll be redirected to login
2. **Enter any name** (e.g., "John Smith") and click Continue
3. **Try these commands:**
   - Type `help` - See all available commands
   - Type `catalog` - Browse product catalog
   - Type `Where is my order?` - Start order tracking
   - Type `ORD-2024-001` - Get complete order details
   - Click 🎤 **microphone** for voice input

4. **Test agent escalation:**
   - Type `agent` or `I need human help`
   - A ticket will be created for human assistance

### 👨‍💼 For Agent Dashboard:

1. **Open:** http://localhost:3000/agent-login
2. **Login with:**
   - Name: `Puneeth` (or any name)
   - Password: `agent123`
3. **Features to test:**
   - **Real-time notifications** (audio + visual) for new tickets
   - **Live chat** with customers
   - **Ticket management** (filter by status)
   - **Close tickets** when done

### 📊 Analytics Dashboard:

1. **Open:** http://localhost:3000/analytics
2. **View:** Real-time metrics and insights

---

## 📦 Sample Order Numbers to Test:

Try these:
- `ORD-2024-001` ✅ (Delivered)
- `ORD-2024-002` 🚚 (In Transit)
- `ORD-2024-003` ⏳ (Processing)
- `ORD-2024-004` 📦 (Shipped)
- `ORD-2024-005` ✅ (Delivered)

---

## 👨‍💼 Test Agent Dashboard:

1. Go to: **http://localhost:3000/agent-login.html**
2. **Name:** Any name (e.g., "Agent Smith")
3. **Password:** `agent123`
4. **Click Login** - You're in the agent dashboard!

---

## 🧪 Run Test Script:

```bash
node test-order-tracking.js
```

This shows all available orders and validates the system.

---

## 🔧 Update Orders:

1. Open: `data/orders.json`
2. Edit any order details
3. Save the file
4. Refresh chatbot - changes are instant! ⚡

---

## 📱 Test Responsive Design:

1. Open the customer interface
2. Press F12 (Developer Tools)
3. Click the device icon (mobile view)
4. Try different screen sizes!

---

## 🎤 Test Voice Feature:

1. Login as customer
2. Click the **microphone button** (bottom right)
3. Allow microphone access
4. Speak: "Where is my order?"
5. Magic! 🎙️

---

## 📊 View Analytics:

Go to: **http://localhost:3000/analytics.html**

See metrics and insights!

---

## ❓ Common Questions

**Q: Port 3000 already in use?**
A: Stop other apps using port 3000, or change the port in code

**Q: Can't login?**
A: Clear browser cache or use incognito mode

**Q: Orders not showing?**
A: Check that `data/orders.json` exists and has valid JSON

**Q: How to stop the server?**
A: Press `Ctrl+C` in the terminal

---

## 🎓 Demo for Your Teacher

**Show these in order:**

1. ✅ Professional UI Design
2. ✅ Customer Login
3. ✅ Order Tracking ("Where is my order?" → provide order number)
4. ✅ Agent Dashboard (login and view tickets)
5. ✅ Real-time Updates (edit `orders.json` and see changes)
6. ✅ Mobile Responsive (resize browser)
7. ✅ Voice Input (click microphone)

---

## 📚 More Information

- **Full Documentation:** See `PROJECT_OVERVIEW.md`
- **Order Tracking Guide:** See `ORDER_TRACKING_README.md`
- **All Files Ready:** No code changes needed!

---

## ✅ Checklist

Before demo, make sure:
- [ ] Server is running (npm start)
- [ ] Browser opens http://localhost:3000
- [ ] Can login as customer
- [ ] Order tracking works with sample orders
- [ ] Agent dashboard accessible
- [ ] No errors in browser console

---

## 🎉 You're Ready!

Everything is set up and working. Just follow the steps above and demonstrate to your teacher!

**Good luck with your presentation! 🚀**

---

Need help? Check the troubleshooting section in `PROJECT_OVERVIEW.md`
