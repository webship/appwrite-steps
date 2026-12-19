@storage
Feature: The files of a bucket
  The project "Shop" has the bucket "Documents" with the file "welcome.txt".

  Background:
    Given I am a logged in user with the "developer" user
    When I open the project "Shop"
    And I open "Storage" in the project menu
    And I open the bucket "Documents"

  Scenario: The files of the bucket
    Then the page heading should be "Documents"
    And the tab "Files" should be selected
    And the list should show 1 row
    And the row with "welcome.txt" should show "text/plain" in the column "mimeType"

  Scenario: A file is uploaded and deleted
    When I open the dialog "Create file"
    And I choose the file "webship-test-note.txt" in the dialog
    And I press "Create" in the dialog
    Then the list should show a row with "webship-test-note.txt"
    And the list should show 2 rows
    When I choose "Delete" on the row with "webship-test-note.txt"
    Then the dialog should ask "Are you sure"
    When I press "Delete" in the dialog
    Then the list should not show a row with "webship-test-note.txt"
    And the list should show 1 row
