import express from "express";
import db from "./config/mongo-db-connection.js";
import dotenv from "dotenv";
dotenv.config();
import cookieParser from "cookie-parser";
import cors from "cors";
import authRoute from "./routes/authRoutes.js";




const app = express();


const port = Number(process.env.PORT || 3000)

app.use(cors({
  origin: process.env.FRONTEND_URL,
  credentials: true,
}));
app.use(express.json());
app.use(cookieParser());

app.use("/auth", authRoute);




app.get('/', (req, res) => {
  res.send('Hello World!');
});


app.listen(port, () => {
    console.log('Server is running on port '+port)
})