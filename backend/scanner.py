import time
import config
import database
import api

def main():
    print(f"=== Starting Polymarket Scanner ===")
    print(f"Target Tag: '{config.TARGET_TAG}'")
    print(f"Database: {config.DB_NAME}")
    print(f"Interval: {config.POLL_INTERVAL_SECONDS} seconds")
    print("===================================\n")
    
    # Ensure the database and tables exist before starting
    database.init_db()
    
    while True:
        try:
            start_time = time.time()
            print(f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] Polling Polymarket API...")
            
            # 1. Fetch data
            markets = api.fetch_markets_by_tag(config.TARGET_TAG)
            
            # 2. Store data
            if markets:
                database.save_snapshots(markets)
                print(f" -> Successfully saved {len(markets)} active markets.")
            else:
                print(" -> No active markets found for this tag.")
                
            # 3. Calculate sleep time to maintain exactly the target interval
            elapsed = time.time() - start_time
            sleep_duration = max(0, config.POLL_INTERVAL_SECONDS - elapsed)
            
            print(f" -> Sleeping for {int(sleep_duration)} seconds...\n")
            time.sleep(sleep_duration)
            
        except KeyboardInterrupt:
            print("\nScanner stopped by user.")
            break
        except Exception as e:
            print(f"\n[Unexpected Error] {e}")
            print("Retrying in 60 seconds...")
            time.sleep(60)

if __name__ == "__main__":
    main()