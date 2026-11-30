import { postGuess } from "@/server/guess-game";

export async function POST(request: Request) {
	return postGuess(request, "jacket");
}
