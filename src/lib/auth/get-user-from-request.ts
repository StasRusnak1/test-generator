import { cookies } from "next/headers";
import { verifyToken } from "./jwt";
import { User } from "@/models/User";
import { connectToDatabase } from "@/lib/db/mongodb";

export async function getCurrentUser() {
  await connectToDatabase();

  const cookieStore = await cookies();
  const token = cookieStore.get("token")?.value;

  if (!token) {
    return null;
  }

  try {
    const decoded = verifyToken(token);

    const user = await User.findById(decoded.userId).select("-passwordHash");

    if (!user) {
      return null;
    }

    return user;
  } catch {
    return null;
  }
}
