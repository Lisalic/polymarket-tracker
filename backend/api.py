import requests
import time
import json
import config

def extract_prices(outcome_prices_str):
    """Safely extracts Yes/No prices from the stringified JSON array."""
    try:
        prices = json.loads(outcome_prices_str)
        if len(prices) >= 2:
            return float(prices[0]), float(prices[1])
    except (json.JSONDecodeError, TypeError, ValueError):
        pass
    return 0.0, 0.0

def fetch_markets_by_tag(target_tag):
    """Polls the Gamma API and returns active markets matching the tag."""
    offset = 0
    matched_markets = []
    target_tag_lower = target_tag.lower()
    
    while True:
        params = {
            "active": "true",
            "closed": "false",
            "limit": config.PAGE_LIMIT,
            "offset": offset
        }
        
        try:
            response = requests.get(config.GAMMA_EVENTS_URL, params=params)
            response.raise_for_status()
            events = response.json()
            
            if not events:
                break
                
            for event in events:
                # Check if the event has our target tag
                raw_tags = event.get("tags", [])
                has_tag = False
                
                for raw_tag in raw_tags:
                    tag_name = raw_tag.get("label", "") if isinstance(raw_tag, dict) else str(raw_tag)
                    if target_tag_lower in tag_name.lower():
                        has_tag = True
                        break
                
                # If the tag matches, extract all its active markets
                if has_tag:
                    for market in event.get("markets", []):
                        if market.get("active") and not market.get("closed"):
                            price_yes, price_no = extract_prices(market.get("outcomePrices", "[]"))
                            
                            matched_markets.append({
                                "market_id": market.get("id"),
                                "event_id": event.get("id"),
                                "question": market.get("question", event.get("title")),
                                "volume": market.get("volumeClob", market.get("volumeNum", 0.0)),
                                "liquidity": market.get("liquidityClob", market.get("liquidityNum", 0.0)),
                                "price_yes": price_yes,
                                "price_no": price_no
                            })

            if len(events) < config.PAGE_LIMIT:
                break
                
            offset += config.PAGE_LIMIT
            time.sleep(config.API_SLEEP_TIME)
            
        except requests.exceptions.RequestException as e:
            print(f"[API Error] Failed to fetch at offset {offset}: {e}")
            break
            
    return matched_markets